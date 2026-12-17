import uuid

from django.db import models
from django.db.models import Q
from django.utils import timezone

LANGUAGES = ("zh-Hant", "ja", "en")
TOPICS = ("love", "work", "life", "family", "friends", "self")
HABITS = ("", "read", "sometimes", "often")


class Member(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    token_hash = models.CharField(max_length=64, unique=True, editable=False)
    locale = models.CharField(max_length=12, default="zh-Hant")
    topics = models.JSONField(default=list, blank=True)
    use_history = models.BooleanField(default=False)
    invites = models.BooleanField(default=False)
    habit = models.CharField(max_length=12, blank=True)
    variant = models.CharField(max_length=1, default="A")
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    demo = models.BooleanField(default=False)
    suspended = models.BooleanField(default=False)


class EntryQuery(models.QuerySet):
    def public(self):
        # A hidden letter must hide every continuation, including direct links.
        return self.filter(hidden=False, author__suspended=False).exclude(
            Q(parent__hidden=True)
            | Q(parent__author__suspended=True)
            | Q(parent__parent__hidden=True)
            | Q(parent__parent__author__suspended=True)
        )


class Entry(models.Model):
    class Kind(models.TextChoices):
        QUESTION = "question", "提問"
        LETTER = "letter", "回信"
        NOTE = "note", "追問與回覆"
        UPDATE = "update", "後續"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="entries")
    kind = models.CharField(max_length=12, choices=Kind)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.CASCADE, related_name="children"
    )
    title = models.CharField(max_length=100, blank=True)
    body = models.TextField(max_length=2000)
    locale = models.CharField(max_length=12)
    place = models.CharField(max_length=24, blank=True)
    topic = models.CharField(max_length=16)
    stamp = models.PositiveSmallIntegerField(default=0)
    # Translation keys are language codes. Source text is never overwritten.
    translations = models.JSONField(default=dict, blank=True)
    signals = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    hidden = models.BooleanField(default=False)
    featured = models.BooleanField(default=False)
    demo = models.BooleanField(default=False, db_index=True)
    objects = EntryQuery.as_manager()

    class Meta:
        indexes = [models.Index(fields=["kind", "hidden", "-created_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["author", "parent"],
                condition=Q(kind="letter"),
                name="one_letter_per_question",
            ),
            models.CheckConstraint(
                condition=(
                    Q(kind="question", parent=None)
                    | (~Q(kind="question") & Q(parent__isnull=False))
                ),
                name="root_is_question",
            ),
        ]

    @property
    def question(self):
        if self.kind == self.Kind.QUESTION:
            return self
        return self.parent.parent if self.kind == self.Kind.NOTE else self.parent

    def __str__(self):
        return self.title or self.body[:40]


class Mark(models.Model):
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    entry = models.ForeignKey(Entry, on_delete=models.CASCADE, related_name="marks")
    kind = models.CharField(
        max_length=12, choices=[("heart", "愛心"), ("save", "收藏"), ("thanks", "感謝")]
    )
    reason = models.CharField(max_length=24, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["member", "entry", "kind"], name="one_mark")]


class Notice(models.Model):
    recipient = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="notices")
    actor = models.ForeignKey(Member, null=True, on_delete=models.CASCADE, related_name="+")
    entry = models.ForeignKey(Entry, on_delete=models.CASCADE)
    kind = models.CharField(max_length=12)
    created_at = models.DateTimeField(default=timezone.now)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["recipient", "read_at", "-created_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["recipient", "actor", "entry", "kind"], name="one_notice"
            )
        ]


class Invitation(models.Model):
    member = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="deliveries")
    question = models.ForeignKey(Entry, on_delete=models.CASCADE, related_name="invitations")
    notice = models.OneToOneField(Notice, on_delete=models.CASCADE, related_name="invitation")
    day = models.DateField(default=timezone.localdate)
    variant = models.CharField(max_length=1)
    reason = models.CharField(max_length=20)
    locale = models.CharField(max_length=12)
    habit = models.CharField(max_length=12, blank=True)
    opened_at = models.DateTimeField(null=True)
    skipped_at = models.DateTimeField(null=True)
    drafted_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["member", "day"], name="daily_invite_limit"),
            models.UniqueConstraint(fields=["member", "question"], name="no_repeat_invitation"),
        ]


class Event(models.Model):
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    visit = models.UUIDField(null=True)
    name = models.CharField(max_length=32)
    entry = models.ForeignKey(Entry, on_delete=models.CASCADE, null=True)
    source = models.CharField(max_length=24, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        indexes = [
            models.Index(fields=["member", "name", "created_at"]),
            models.Index(fields=["name", "entry"]),
        ]


class Report(models.Model):
    entry = models.ForeignKey(Entry, on_delete=models.CASCADE)
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    reason = models.CharField(max_length=20)
    resolved = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["member", "entry"], name="one_report")]


class Review(models.Model):
    """Independent human coding, kept separate from reader reactions."""

    letter = models.ForeignKey(
        Entry, on_delete=models.CASCADE, limit_choices_to={"kind": "letter"}, related_name="reviews"
    )
    reviewer = models.ForeignKey("auth.User", on_delete=models.CASCADE)
    specific = models.BooleanField(help_text="這封回信切題且包含具體親身細節")
    perspective = models.CharField(
        max_length=80, blank=True, help_text="同一問題下，相近觀點使用相同代號"
    )
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["reviewer", "letter"], name="one_review_per_person")
        ]
