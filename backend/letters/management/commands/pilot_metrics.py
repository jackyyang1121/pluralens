"""Small-cohort report, with raw denominators and no free text or public identity."""

import json
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta
from math import ceil

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from letters.models import Entry, Event, Invitation, Mark, Member

DAY = timedelta(days=1)


def ratio(n, total):
    return {"n": n, "of": total, "rate": round(n / total, 4) if total else None}


def review_status(letter):
    verdicts = {r.reviewer_id: r.specific for r in letter.reviews.all()}
    if len(verdicts) < 2:
        return "awaiting_review"
    if len(set(verdicts.values())) > 1:
        return "disagree"
    return "qualified" if all(verdicts.values()) else "not_qualified"


def coverage(questions, replies, omit=()):
    buckets = {"0": 0, "1": 0, "2": 0, "3+": 0}
    for q in questions:
        people = {
            r.author_id
            for r in replies[q.pk]
            if r.author_id not in omit and r.created_at <= q.created_at + DAY
        }
        buckets[str(len(people)) if len(people) < 3 else "3+"] += 1
    return buckets


def report(start, now):
    end = min(start + 14 * DAY, now)
    week = start + 7 * DAY
    span = {"created_at__gte": start, "created_at__lt": end}
    people = {m.id: m for m in Member.objects.filter(demo=False, suspended=False)}
    questions = list(Entry.objects.public().filter(kind="question", demo=False, **span))
    mature = [q for q in questions if q.created_at + DAY <= now]
    real = Entry.objects.public().filter(demo=False, parent__demo=False, kind="letter")
    replies = defaultdict(list)
    letters = {}
    for letter in (
        real.filter(created_at__gte=start, created_at__lt=end + DAY)
        .select_related("parent")
        .prefetch_related("reviews")
    ):
        replies[letter.parent_id].append(letter)
        letters[letter.id] = letter
    period = [letter for letter in letters.values() if letter.created_at < end]
    writers = Counter(letter.author_id for letter in period)
    top = dict(writers.most_common(ceil(len(writers) * 0.1)))
    events = (
        Event.objects.filter(**span, member_id__in=people)
        .filter(
            Q(entry=None)
            | Q(
                entry__in=Entry.objects.public()
                .filter(demo=False)
                .exclude(parent__demo=True)
                .exclude(parent__parent__demo=True)
            )
        )
        .values_list("member_id", "name", "entry_id", "visit", "source", "created_at")
    )
    opens, ends, seen, week2, week2_read, week2_inbox, read_my_reply, visits, ask_sessions = [
        set() for _ in range(9)
    ]
    counts = Counter()
    q_owners = dict(
        Entry.objects.filter(kind="question", demo=False).values_list("id", "author_id")
    )
    letter_parents = {
        pk: (q_id, author) for pk, q_id, author in real.values_list("id", "parent_id", "author_id")
    }
    first_visitors = set()
    arrived_from_share = set()
    for m, name, e, visit, source, ts in events.order_by("created_at"):
        counts[name] += 1
        if name == "visit":
            visits.add((m, visit))
            if ts < week:
                first_visitors.add(m)
            if source == "share":
                arrived_from_share.add((m, visit))
        if name == "sent_question":
            ask_sessions.add((m, visit))
        if name == "impression" and e in q_owners and q_owners[e] != m:
            seen.add((m, e))
        if name == "question_open" and e in q_owners and q_owners[e] != m:
            opens.add((m, visit))
            if ts >= week:
                week2_read.add(m)
        if ts >= week:
            week2.add(m)
            if name == "inbox_open":
                week2_inbox.add(m)
        if name == "letter_end" and e in letter_parents:
            qid, author_id = letter_parents[e]
            if q_owners[qid] == m:
                read_my_reply.add(qid)
            elif author_id != m and (m, qid) in seen:
                ends.add((m, qid))
    first_week = {letter.author_id for letter in period if letter.created_at < week}
    second_week = {letter.author_id for letter in period if letter.created_at >= week}
    asked = {q.author_id for q in questions if q.created_at < week}
    received = {q.pk for q in questions if any(letter.created_at < end for letter in replies[q.pk])}
    first_received = {}
    for letter in sorted(period, key=lambda entry: entry.created_at):
        first_received.setdefault(letter.parent.author_id, letter.created_at)
    first_authors = {}
    for letter in sorted(period, key=lambda entry: entry.created_at):
        first_authors.setdefault(letter.author_id, letter.created_at)
    previous = set(real.filter(created_at__lt=start).values_list("author_id", flat=True))
    first_after = {
        m for m, ts in first_received.items() if m not in previous and first_authors.get(m, ts) > ts
    }
    followups = {
        letters[letter].parent_id
        for letter, m in Entry.objects.public()
        .filter(kind="note", parent_id__in=letters, **span)
        .values_list("parent_id", "author_id")
        if m == letters[letter].parent.author_id
    }
    useful = defaultdict(set)
    thanked = set()
    new_cross = 0
    for l_id, reason in Mark.objects.filter(
        kind="thanks", entry_id__in=letters, created_at__lt=end
    ).values_list("entry_id", "reason"):
        letter = letters[l_id]
        thanked.add(letter.parent_id)
        if reason == "new" and letter.locale != letter.parent.locale:
            new_cross += 1
        perspectives = {r.perspective for r in letter.reviews.all() if r.perspective}
        if review_status(letter) == "qualified" and len(perspectives) == 1:
            useful[letter.parent_id].update(perspectives)
    arms = defaultdict(Counter)
    strata = defaultdict(Counter)
    matched = defaultdict(set)
    invites = Invitation.objects.select_related("notice").filter(
        question__in=questions, member_id__in=people, notice__created_at__lt=end
    )
    for inv in invites:
        delivered = inv.notice.created_at
        matched[inv.question_id].add(inv.variant)
        response = next(
            (
                letter
                for letter in replies[inv.question_id]
                if letter.author_id == inv.member_id
                and delivered <= letter.created_at <= delivered + DAY
            ),
            None,
        )
        for row in (
            arms[inv.variant],
            strata[f"{inv.locale}/{inv.habit or 'unknown'}/{inv.variant}"],
        ):
            row["delivered"] += 1
            for label, val in (
                ("opened", inv.opened_at),
                ("drafted", inv.drafted_at),
                ("skipped", inv.skipped_at),
            ):
                row[label] += int(val is not None)
            if delivered + DAY <= now:
                row["mature"] += 1
                if response:
                    row["replied_24h"] += 1
                    row[review_status(response)] += 1
                    row["first_time"] += int(
                        inv.member_id not in previous
                        and first_authors.get(inv.member_id) == response.created_at
                    )
    for row in [*arms.values(), *strata.values()]:
        row["reply_rate"] = ratio(row["replied_24h"], row["mature"])
        row["qualified_rate"] = ratio(row["qualified"], row["mature"])
    no_ask = first_visitors - asked
    session_read_no_ask = opens - ask_sessions
    cross = [letter for letter in period if letter.locale != letter.parent.locale]
    return {
        "from": start.isoformat(),
        "until": end.isoformat(),
        "complete": now >= start + 14 * DAY,
        "events": dict(counts),
        "curiosity": {
            "opened_another_question_without_asking": ratio(
                len(session_read_no_ask & visits), len(visits)
            ),
            "shared_link_visits": len(arrived_from_share),
            "read_to_end_after_impression": ratio(len(ends & seen), len(seen)),
        },
        "supply": {
            "questions": len(questions),
            "pending_24h": len(questions) - len(mature),
            "unique_writers": len(writers),
            "letters": len(period),
            "coverage_24h": coverage(mature, replies),
            "coverage_without_top_decile": coverage(mature, replies, top),
            "top_decile_share": ratio(sum(top.values()), len(period)),
            "qualified_coverage_24h": coverage(
                mature,
                defaultdict(
                    list,
                    {
                        q: [letter for letter in ls if review_status(letter) == "qualified"]
                        for q, ls in replies.items()
                    },
                ),
            ),
            "two_useful_perspectives": ratio(
                sum(len(useful[q.id]) >= 2 for q in mature), len(mature)
            ),
            "no_thanks_recorded": len({q.pk for q in mature} - thanked),
        },
        "invites": {
            "arms": arms,
            "strata": strata,
            "questions_in_both_arms": sum(len(a) == 2 for a in matched.values()),
            "no_invite": len(questions) - len(matched),
        },
        "response": {
            "asker_read": ratio(len(received & read_my_reply), len(received)),
            "asker_follow_up": ratio(len(received & followups), len(received)),
            "first_answer_after_receiving": ratio(
                len(first_after), len(set(first_received) - previous)
            ),
            "cross_language_new_perspective": ratio(new_cross, len(cross)),
        },
        "week_two": {
            "visited": ratio(len(week2 & first_visitors), len(first_visitors)),
            "visited_without_asking": ratio(len(week2 & no_ask), len(no_ask)),
            "read_others": len(week2_read),
            "inbox_without_reading_others": len(week2_inbox - week2_read - second_week),
            "repeat_writers": ratio(len(first_week & second_week), len(first_week)),
            "repeat_by_habit": {
                habit or "unknown": ratio(len(group & second_week), len(group))
                for habit in {people[m].habit for m in first_week}
                if (group := {m for m in first_week if people[m].habit == habit})
            },
        },
    }


class Command(BaseCommand):
    help = "14-day, Taipei calendar cohort. Excludes samples, removed posts and suspended accounts."

    def add_arguments(self, parser):
        parser.add_argument("--start", default=settings.PILOT_START)

    def handle(self, *args, **opts):
        try:
            day = (
                date.fromisoformat(opts["start"])
                if opts["start"]
                else timezone.localdate() - timedelta(days=13)
            )
        except ValueError:
            raise CommandError("Use YYYY-MM-DD") from None
        start = timezone.make_aware(datetime.combine(day, time.min))
        if start > timezone.now():
            raise CommandError("Start must not be in the future")
        self.stdout.write(json.dumps(report(start, timezone.now()), ensure_ascii=False, indent=2))
