from django.contrib import admin

from .models import Entry, Invitation, Member, Report, Review


@admin.action(description="隱藏內容與附屬對話")
def hide(modeladmin, request, queryset):
    queryset.update(hidden=True)


@admin.register(Entry)
class EntryAdmin(admin.ModelAdmin):
    list_display = (
        "__str__",
        "kind",
        "topic",
        "locale",
        "created_at",
        "demo",
        "hidden",
        "featured",
    )
    list_filter = ("kind", "topic", "hidden", "demo")
    actions = [hide]
    search_fields = ["title", "body"]
    readonly_fields = [
        "author",
        "parent",
        "signals",
        "demo",
        "kind",
        "title",
        "body",
        "locale",
        "topic",
        "place",
        "created_at",
    ]


@admin.action(description="隱藏檢舉內容並結案")
def take_down(modeladmin, request, queryset):
    Entry.objects.filter(pk__in=queryset.values("entry_id")).update(hidden=True)
    queryset.update(resolved=True)


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ("entry", "reason", "created_at", "resolved")
    list_filter = ("resolved", "reason")
    actions = [take_down]


@admin.register(Member)
class MemberAdmin(admin.ModelAdmin):
    list_display = ("id", "created_at", "locale", "suspended", "demo")
    readonly_fields = ["id", "variant", "created_at", "demo"]


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ("letter", "specific", "perspective")
    fields = ("letter", "question_text", "letter_text", "specific", "perspective")
    readonly_fields = ("question_text", "letter_text")

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "letter":
            kwargs["queryset"] = (
                Entry.objects.public()
                .filter(kind="letter", demo=False, parent__demo=False)
                .exclude(reviews__reviewer=request.user)
                .select_related("parent")
            )
        field = super().formfield_for_foreignkey(db_field, request, **kwargs)
        if db_field.name == "letter":
            field.label_from_instance = lambda e: f"{e.parent.title}　／　{e.body}"
        return field

    def get_readonly_fields(self, request, obj=None):
        return (*self.readonly_fields, "letter") if obj else self.readonly_fields

    def question_text(self, obj):
        return obj.letter.parent.title + " " + obj.letter.parent.body if obj else ""

    def letter_text(self, obj):
        return obj.letter.body if obj else ""

    def save_model(self, request, obj, form, change):
        obj.reviewer = request.user
        super().save_model(request, obj, form, change)

    def get_queryset(self, request):
        qs = super().get_queryset(request)
        return qs if request.user.is_superuser else qs.filter(reviewer=request.user)


admin.site.register(Invitation)
