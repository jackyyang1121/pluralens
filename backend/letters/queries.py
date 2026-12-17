from django.db.models import Count, Exists, OuterRef, Q, Subquery

from .models import Entry, Mark, Notice


def entries(member):
    own = Mark.objects.filter(entry=OuterRef("pk"), member=member)
    letters = Entry.objects.filter(
        parent=OuterRef("pk"), kind="letter", hidden=False, author__suspended=False
    )
    return Entry.objects.public().annotate(
        hearts=Count("marks", filter=Q(marks__kind="heart")),
        liked=Exists(own.filter(kind="heart")),
        saved=Exists(own.filter(kind="save")),
        thanked=Exists(own.filter(kind="thanks")),
        answered=Exists(letters.filter(author=member)),
        letters=Subquery(letters.values("parent").annotate(n=Count("pk")).values("n")),
        updated=Exists(Entry.objects.filter(parent=OuterRef("pk"), kind="update", hidden=False)),
    )


def notices(member):
    return Notice.objects.filter(recipient=member, entry__in=Entry.objects.public()).exclude(
        actor__suspended=True
    )


def render(entry, member):
    translated = entry.translations.get(member.locale)
    return {
        "id": entry.pk,
        "kind": entry.kind,
        "parent": entry.parent_id,
        "title": translated["title"] if translated else entry.title,
        "body": translated["body"] if translated else entry.body,
        "original": {"title": entry.title, "body": entry.body} if translated else None,
        "locale": entry.locale,
        "place": entry.place,
        "topic": entry.topic,
        "stamp": entry.stamp,
        "created": entry.created_at,
        "mine": entry.author_id == member.pk,
        "demo": entry.demo,
        "hearts": entry.hearts,
        "liked": entry.liked,
        "saved": entry.saved,
        "thanked": entry.thanked,
        "letters": entry.letters or 0,
        "answered": entry.answered,
        "updated": entry.updated,
        "match": getattr(entry, "match", ""),
    }
