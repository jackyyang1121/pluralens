import re
import secrets

from django.conf import settings
from django.db import transaction
from django.db.models import OuterRef, Q, Subquery
from django.utils import timezone

from .api import check, digest, endpoint, event, field, limit, uid
from .matching import assign_variant, invite, match_waiting, order_for, prepare
from .models import HABITS, LANGUAGES, TOPICS, Entry, Invitation, Mark, Member, Notice, Report
from .queries import entries, notices, render


def profile(m):
    return {
        "locale": m.locale,
        "topics": m.topics,
        "history": m.use_history,
        "invites": m.invites,
        "habit": m.habit,
        "unread": notices(m).filter(read_at=None).count(),
        "ai": settings.AI_ENABLED,
    }


@endpoint("POST", public=True)
def start(request):
    limit("start:" + request.META.get("REMOTE_ADDR", ""), 60)
    token = secrets.token_urlsafe(36)
    locale = field(request.data, "locale", 12) or "zh-Hant"
    check(locale in LANGUAGES)
    member = Member.objects.create(
        token_hash=digest(token), locale=locale, variant=secrets.choice("AB")
    )
    return {"token": token, "me": profile(member)}


@endpoint("GET", "PATCH", "DELETE")
def me(request):
    m = request.member
    if request.method == "DELETE":
        m.delete()
        return {"ok": True}
    if request.method == "PATCH":
        data = request.data
        topics = data.get("topics", [])
        check(
            isinstance(topics, list)
            and len(topics) <= len(TOPICS)
            and all(t in TOPICS for t in topics)
        )
        check(isinstance(data.get("history"), bool) and isinstance(data.get("invites"), bool))
        first_opt_in = not m.invites and data["invites"]
        m.topics, m.use_history, m.invites = topics, data["history"], data["invites"]
        m.locale = field(data, "locale", 12, True, LANGUAGES)
        m.habit = field(data, "habit", 12, choices=HABITS)
        if first_opt_in:
            assign_variant(m)
        m.save(update_fields=["topics", "use_history", "invites", "locale", "habit", "variant"])
        event(request, "preferences")
        if first_opt_in:
            event(request, "invite_consent")
        match_waiting(m)
    return profile(m)


@endpoint("GET")
def world(request):
    m = request.member
    qs = entries(m).filter(kind="question").order_by("-created_at")
    mode = field(request.GET, "mode", 12) or "forYou"
    topic = field(request.GET, "topic", 16)
    search = field(request.GET, "q", 80)
    if topic:
        check(topic in TOPICS)
        qs = qs.filter(topic=topic)
    if search:
        qs = qs.filter(
            Q(title__icontains=search)
            | Q(body__icontains=search)
            | Q(translations__icontains=search)
        )
    featured = None
    if not search and not topic and mode == "forYou":
        featured = qs.filter(featured=True).order_by("demo", "-created_at").first()
        if not featured:
            featured = qs.filter(letters__gt=0).first() or qs.first()
        if featured:
            qs = qs.exclude(pk=featured.pk)
    if mode == "waiting":
        qs = qs.filter(letters__isnull=True).exclude(author=m)
    elif mode == "saved":
        qs = qs.filter(saved=True)
    elif mode == "mine":
        qs = qs.filter(author=m)
    elif mode == "sent":
        qs = qs.filter(answered=True)
    elif mode == "forYou":
        qs = order_for(m, qs)
    else:
        check(mode == "new")
    raw = field(request.GET, "page", 5) or "0"
    check(raw.isascii() and raw.isdecimal())
    page = int(raw)
    rows = list(qs[page * 12 : page * 12 + 13])
    return {
        "featured": render(featured, m) if featured else None,
        "items": [render(e, m) for e in rows[:12]],
        "more": len(rows) > 12,
    }


@endpoint("GET", "DELETE")
def detail(request, pk):
    m = request.member
    if request.method == "DELETE":
        entry = Entry.objects.get(pk=pk, author=m)
        entry.delete()
        return {"ok": True}
    qs = entries(m)
    question = qs.get(pk=pk, kind="question")
    children = list(qs.filter(parent=question).order_by("created_at"))
    notes = {}
    for note in qs.filter(parent_id__in=[e.pk for e in children if e.kind == "letter"]).order_by(
        "created_at"
    ):
        notes.setdefault(note.parent_id, []).append(
            {**render(note, m), "asker": note.author_id == question.author_id}
        )
    letters = []
    for letter in children:
        if letter.kind == "letter":
            trail = notes.get(letter.pk, [])
            turn = (question.author_id == m.pk or letter.author_id == m.pk) and not (
                trail[-1]["mine"] if trail else letter.author_id == m.pk
            )
            letters.append({**render(letter, m), "notes": trail, "turn": turn})
    return {
        "question": render(question, m),
        "letters": letters,
        "updates": [render(e, m) for e in children if e.kind == "update"],
    }


def notify(recipient_id, actor, entry, kind):
    if recipient_id != actor.id:
        Notice.objects.get_or_create(recipient_id=recipient_id, actor=actor, entry=entry, kind=kind)


def broadcast(m, e):
    if e.kind == "letter":
        notify(e.parent.author_id, m, e, e.kind)
    if e.kind == "note":
        q = e.parent.parent
        notify(q.author_id if m.pk == e.parent.author_id else e.parent.author_id, m, e, "note")
    if e.kind in ("update", "letter"):
        members = set(e.parent.marks.filter(kind="save").values_list("member_id", flat=True))
        if e.kind == "update":
            members.update(
                e.parent.children.public().filter(kind="letter").values_list("author_id", flat=True)
            )
        members.discard(e.parent.author_id)
        for member_id in members:
            notify(member_id, m, e, "update" if e.kind == "update" else "saved_letter")


def validate_parent(m, kind, parent):
    if kind == "question":
        check(parent is None)
        return
    check(parent and parent.kind == ("letter" if kind == "note" else "question"))
    if kind == "letter":
        check(m.pk != parent.author_id, "own", 403)
        check(not parent.children.filter(kind="letter", author=m).exists(), "answered", 409)
    if kind == "note":
        check(m.pk in (parent.author_id, parent.parent.author_id), "forbidden", 403)
        last = parent.children.public().order_by("-created_at").first() or parent
        check(m.pk != last.author_id, "wait", 409)
    if kind == "update":
        check(m.pk == parent.author_id, "forbidden", 403)


@endpoint("POST")
def publish(request):
    m, data = request.member, request.data
    kind = field(data, "kind", 12, True, Entry.Kind.values)
    limit("post:" + str(m.pk), 12)
    title = field(data, "title", 100 if kind == "question" else 32, kind == "question")
    body = field(data, "body", 2000, kind != "question")
    place = field(data, "place", 24)
    locale = field(data, "locale", 12, True, LANGUAGES)
    check(
        not re.search(
            r"(?i)https?://|[\w.+-]+@[\w.-]+\.\w+|(?:\d[\s-]?){9}", title + " " + body + " " + place
        ),
        "contact",
    )
    parent = None
    if data.get("parent"):
        parent = Entry.objects.public().get(pk=uid(data["parent"]))
    validate_parent(m, kind, parent)
    topic = parent.topic if parent else field(data, "topic", 16, True, TOPICS)
    stamp = data.get("stamp", secrets.randbelow(9))
    check(type(stamp) is int and 0 <= stamp < 9)
    signals, translations = prepare(title, body, locale)
    with transaction.atomic():
        if parent:
            parent = Entry.objects.public().select_for_update(of=("self",)).get(pk=parent.pk)
            validate_parent(m, kind, parent)
        entry = Entry.objects.create(
            author=m,
            kind=kind,
            parent=parent,
            topic=topic,
            title=title,
            body=body,
            place=place,
            locale=locale,
            signals=signals,
            translations=translations,
            stamp=stamp,
        )
        event(request, "sent_" + kind, entry)
        if kind in ("letter", "question") and data.get("inviteMe") is True:
            member = Member.objects.select_for_update().get(pk=m.pk)
            member.topics = sorted(set(member.topics) | {topic})
            if not member.invites:
                assign_variant(member)
            member.invites = True
            member.save(update_fields=["topics", "invites", "variant"])
            event(request, "invite_consent", entry)
        broadcast(m, entry)
    if kind == "question":
        invite(entry.pk)
    if kind in ("letter", "question") and data.get("inviteMe") is True:
        match_waiting(member)
    return {"id": entry.pk, "question": entry.question.pk, "translated": bool(translations)}


@endpoint("POST")
@transaction.atomic
def mark(request, pk):
    m, data = request.member, request.data
    kind = field(data, "kind", 12, True, ("save", "heart", "thanks"))
    active = data.get("active")
    check(isinstance(active, bool))
    entry = (
        Entry.objects.public()
        .select_for_update(of=("self",))
        .get(pk=pk, kind__in=["question", "letter"])
    )
    check(kind != "save" or entry.kind == "question")
    check(
        kind != "thanks" or (entry.kind == "letter" and entry.parent.author_id == m.pk),
        "forbidden",
        403,
    )
    check(kind == "save" or entry.author_id != m.pk, "own", 403)
    reason = (
        field(data, "reason", 24, choices=("", "new", "understood", "action"))
        if kind == "thanks"
        else ""
    )
    if active:
        _, created = Mark.objects.update_or_create(
            member=m, entry=entry, kind=kind, defaults={"reason": reason}
        )
        if created:
            if kind != "save":
                notify(entry.author_id, m, entry, kind)
            event(request, kind, entry)
    else:
        if Mark.objects.filter(member=m, entry=entry, kind=kind).delete()[0]:
            Notice.objects.filter(actor=m, entry=entry, kind=kind).delete()
            event(request, "undo_" + kind, entry)
    return render(entries(m).get(pk=pk), m)


@endpoint("POST")
def report(request, pk):
    entry = Entry.objects.public().get(pk=pk)
    check(entry.author_id != request.member.pk)
    reason = field(request.data, "reason", 20, True, ("spam", "privacy", "harm", "other"))
    Report.objects.get_or_create(member=request.member, entry=entry, defaults={"reason": reason})
    return {"ok": True}


@endpoint("GET")
def inbox(request):
    m = request.member
    items = []
    rows = (
        notices(m)
        .select_related("entry__parent__parent", "invitation")
        .annotate(
            feedback=Subquery(
                Mark.objects.filter(
                    kind="thanks", entry_id=OuterRef("entry_id"), member_id=OuterRef("actor_id")
                ).values("reason")[:1]
            )
        )
        .order_by("-created_at")
    )
    for n in rows[:100]:
        e = n.entry
        q = e.question
        letter = e if e.kind == "letter" else e.parent if e.kind == "note" else None
        reason = n.feedback if n.kind == "thanks" else ""
        if n.kind == "invite":
            if n.invitation.skipped_at:
                continue
            if n.invitation.variant == "B":
                reason = n.invitation.reason
        items.append(
            {
                "id": n.pk,
                "kind": n.kind,
                "created": n.created_at,
                "read": bool(n.read_at),
                "question": q.pk,
                "letter": letter.pk if letter else None,
                "reason": reason,
                "title": q.translations.get(m.locale, {}).get("title", q.title),
                "demo": q.demo,
            }
        )
    return {"items": items}


@endpoint("POST")
def read(request):
    data = request.data
    now = timezone.now()
    rows = notices(request.member)
    if data.get("all") is True:
        rows.filter(read_at=None).update(read_at=now)
    else:
        check(type(data.get("id")) is int)
        n = rows.get(pk=data["id"])
        if n.kind == "invite":
            inv = Invitation.objects.filter(notice=n)
            if data.get("skip") is True:
                inv.update(skipped_at=now)
            else:
                inv.filter(opened_at=None).update(opened_at=now)
        if not n.read_at:
            n.read_at = now
            n.save(update_fields=["read_at"])
    return {"unread": rows.filter(read_at=None).count()}


@endpoint("POST")
def log(request):
    data = request.data
    name = field(
        data,
        "name",
        32,
        True,
        (
            "visit",
            "impression",
            "question_open",
            "letter_open",
            "letter_end",
            "update_read",
            "draft_letter",
            "draft_question",
            "share",
            "original",
            "ask_open",
            "inbox_open",
        ),
    )
    source = field(
        data,
        "source",
        24,
        choices=(
            "",
            "direct",
            "share",
            "featured",
            "new",
            "waiting",
            "forYou",
            "inbox",
            "saved",
            "sent",
            "mine",
            "invite",
            "search",
            "pwa",
            "link",
        ),
    )
    entry = None
    if data.get("entry"):
        entry = Entry.objects.public().get(pk=uid(data["entry"]))
    if name == "draft_letter" and entry:
        request.member.deliveries.filter(question=entry, drafted_at=None).update(
            drafted_at=timezone.now()
        )
    event(request, name, entry, source)
    return {"ok": True}
