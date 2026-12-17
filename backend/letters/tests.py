import json
import uuid
from datetime import timedelta
from unittest.mock import patch

import httpx
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from django.utils import timezone

from .api import digest
from .management.commands.pilot_metrics import report
from .matching import affinity, interests, invite, prepare
from .models import Entry, Event, Invitation, Member, Notice, Report, Review


def post(client, url, **data):
    return client.post("/api/" + url, data, content_type="application/json")


def identity(locale="zh-Hant"):
    c = Client(enforce_csrf_checks=True)
    res = post(c, "start", locale=locale).json()
    c.defaults["HTTP_AUTHORIZATION"] = "Bearer " + res["token"]
    c.defaults["HTTP_X_VISIT"] = str(uuid.uuid4())
    return c, Member.objects.get(token_hash=digest(res["token"]))


def write(c, kind="question", parent=None, **kwargs):
    data = {
        "locale": "zh-Hant",
        "title": "如果我主動約他，會不會更好？" if kind == "question" else "",
        "body": "我後來才發現，每一次都是我在約他。",
        "topic": "love",
    }
    return post(c, "entries", kind=kind, parent=parent, **(data | kwargs))


def listing(c):
    return c.get("/api/inbox").json()["items"]


def react(c, pk, kind="heart", active=True, reason=""):
    return post(c, f"entries/{pk}/mark", kind=kind, active=active, reason=reason)


@override_settings(AI_ENABLED=False, PILOT_START="")
class LettersTests(TestCase):
    def setUp(self):
        cache.clear()
        self.a, self.alice = identity()
        self.b, self.bob = identity()
        self.c, self.cam = identity()
        self.q = write(self.a).json()["id"]
        self.link = "/api/entries/" + self.q

    def test_identity_and_privacy(self):
        self.assertEqual(Client().get(self.link).status_code, 401)
        row = self.b.get(self.link).json()["question"]
        self.assertFalse(row["mine"])
        self.assertNotIn("author", row)
        self.assertNotIn("token", row)
        self.assertEqual(self.c.delete(self.link).status_code, 404)
        self.assertEqual(write(self.b, body="test@site.test").status_code, 400)
        self.assertEqual(write(self.c, title=" ").status_code, 400)
        self.assertEqual(write(self.b, title="ok", locale="fr").status_code, 400)
        self.assertEqual(
            self.a.post("/api/entries", "[]", content_type="application/json").status_code, 400
        )
        self.assertEqual(post(self.b, "log", name="sent_letter").status_code, 400)

    def test_conversation_is_public_but_only_two_writers(self):
        self.assertEqual(write(self.a, "letter", self.q).status_code, 403)
        lid = write(self.b, "letter", self.q).json()["id"]
        self.assertEqual(write(self.b, "letter", self.q).status_code, 409)
        self.assertEqual(listing(self.a)[0]["letter"], lid)
        self.assertFalse(self.c.get(self.link).json()["letters"][0]["turn"])
        self.assertEqual(write(self.c, "note", lid).status_code, 403)
        self.assertEqual(write(self.b, "note", lid).status_code, 409)
        self.assertEqual(write(self.a, "note", lid).status_code, 200)
        self.assertEqual(write(self.a, "note", lid).status_code, 409)
        self.assertEqual(listing(self.b)[0]["kind"], "note")
        self.assertEqual(write(self.b, "note", lid).status_code, 200)
        trail = self.c.get(self.link).json()["letters"][0]["notes"]
        self.assertEqual([note["asker"] for note in trail], [True, False])
        self.assertEqual(write(self.c, "update", self.q).status_code, 403)
        self.assertEqual(write(self.a, "update", self.q).status_code, 200)
        self.assertEqual(listing(self.b)[0]["kind"], "update")
        self.assertEqual(self.b.delete("/api/entries/" + lid).status_code, 200)
        self.assertFalse(Entry.objects.filter(kind="note").exists())

    def test_hearts_saves_feedback_and_seen_state(self):
        self.assertEqual(react(self.a, self.q).status_code, 403)
        self.assertEqual(react(self.c, self.q, "save").status_code, 200)
        for _ in range(2):
            self.assertEqual(react(self.b, self.q).json()["hearts"], 1)
        self.assertEqual(len(listing(self.a)), 1)
        self.assertEqual(self.b.get("/api/world?mode=new").json()["items"][0]["hearts"], 1)
        self.assertEqual(react(self.b, self.q, active=False).json()["hearts"], 0)
        self.assertFalse(listing(self.a))
        lid = write(self.b, "letter", self.q).json()["id"]
        self.assertEqual(listing(self.c)[0]["kind"], "saved_letter")
        self.assertEqual(len(self.c.get("/api/world?mode=saved").json()["items"]), 1)
        self.assertEqual(len(self.b.get("/api/world?mode=sent").json()["items"]), 1)
        self.assertEqual(react(self.c, lid, "thanks").status_code, 403)
        self.assertTrue(react(self.a, lid, "thanks", reason="new").json()["thanked"])
        notification = listing(self.b)[0]
        self.assertEqual(notification["reason"], "new")
        self.assertEqual(post(self.a, "read", id=notification["id"]).status_code, 404)
        self.assertEqual(post(self.b, "read", id=notification["id"]).json()["unread"], 0)
        self.assertTrue(listing(self.b)[0]["read"])

    def test_report_moderation_and_account_erasure(self):
        lid = write(self.b, "letter", self.q).json()["id"]
        write(self.a, "note", lid)
        for _ in range(2):
            post(self.c, f"entries/{lid}/report", reason="privacy")
        self.assertEqual(Report.objects.count(), 1)
        Entry.objects.filter(pk=lid).update(hidden=True)
        self.assertFalse(listing(self.a))
        self.assertFalse(listing(self.b))
        self.assertFalse(self.a.get(self.link).json()["letters"])
        self.assertEqual(self.c.get("/api/world?mode=waiting").json()["items"][0]["letters"], 0)
        self.assertEqual(react(self.c, lid).status_code, 404)
        self.assertEqual(self.a.delete("/api/me").status_code, 200)
        self.assertFalse(Entry.objects.exists())
        self.assertFalse(Event.objects.exists())
        self.assertEqual(self.a.get("/api/me").status_code, 401)

    def test_opt_in_and_cap(self):
        self.assertEqual(Invitation.objects.count(), 0)
        write(self.b, "letter", self.q, inviteMe=True)
        q2 = write(self.a).json()["id"]
        self.assertEqual(listing(self.b)[0]["kind"], "invite")
        write(self.a)
        self.assertEqual(Invitation.objects.count(), 1)
        self.assertEqual(invite(q2), 0)
        post(self.b, "read", id=listing(self.b)[0]["id"])
        post(self.b, "log", name="draft_letter", entry=q2)
        invitation = Invitation.objects.get()
        self.assertIsNotNone(invitation.opened_at)
        self.assertIsNotNone(invitation.drafted_at)
        self.assertEqual(Notice.objects.filter(kind="invite", recipient=self.cam).count(), 0)
        self.assertEqual(self.a.get("/api/world?q=主動").status_code, 200)

    def test_study_caps_and_skip(self):
        for i in range(24):
            Member.objects.create(
                token_hash=digest(str(i)), topics=["love"], variant="AB"[i % 2], invites=True
            )
        self.assertEqual(invite(self.q), 20)
        self.assertEqual(invite(self.q), 0)
        self.assertEqual(Invitation.objects.filter(variant="A").count(), 10)
        self.bob.topics = ["work"]
        self.bob.invites = True
        self.bob.save()
        write(self.a, topic="work")
        post(self.b, "read", id=listing(self.b)[0]["id"], skip=True)
        self.assertFalse(listing(self.b))
        with override_settings(PILOT_START=(timezone.localdate() - timedelta(days=7)).isoformat()):
            q = write(self.a).json()["id"]
            self.assertFalse(Invitation.objects.filter(question_id=q).exists())

    def test_consent_and_different_perspectives(self):
        q = Entry.objects.get(pk=self.q)
        write(self.b, body="我等了一個星期。", title="這段關係")
        self.assertEqual(affinity(q, interests(self.bob)), "")
        self.bob.use_history = True
        self.assertEqual(affinity(q, interests(self.bob)), "different")

    def test_new_reader_can_match_an_earlier_question(self):
        response = self.b.patch(
            "/api/me",
            {
                "locale": "zh-Hant",
                "invites": True,
                "history": False,
                "topics": ["love"],
                "habit": "read",
            },
            content_type="application/json",
        )
        self.assertEqual(response.json()["unread"], 1)
        self.assertEqual(listing(self.b)[0]["question"], self.q)
        self.assertEqual(Invitation.objects.get().habit, "read")

    def test_admin_metrics_access(self):
        private = "/admin/pilot/"
        self.assertEqual(self.a.get(private).status_code, 302)
        user = get_user_model().objects.create(username="staff", is_staff=True)
        self.a.force_login(user)
        self.assertEqual(self.a.get(private).status_code, 403)
        user.is_superuser = True
        user.save()
        self.assertContains(self.a.get(private), "兩週問答實驗")
        self.assertEqual(self.a.get(private + "?format=json").json()["supply"]["questions"], 1)
        self.assertContains(self.a.get("/admin/"), private)

    @override_settings(DEBUG=True)
    def test_examples_are_idempotent_translated_and_excluded(self):
        call_command("seed_demo")
        call_command("seed_demo")
        self.assertEqual(Entry.objects.filter(demo=True, kind="question").count(), 10)
        for entry in Entry.objects.filter(demo=True):
            self.assertEqual({entry.locale, *entry.translations.keys()}, {"zh-Hant", "ja", "en"})
        now = timezone.now()
        metrics = report(now - timedelta(days=1), now)
        self.assertEqual(metrics["supply"]["questions"], 1)
        self.assertEqual(metrics["supply"]["letters"], 0)

    def test_metrics_count_zeros_first_readers_and_unreviewed(self):
        now = timezone.now()
        self.bob.invites = True
        self.bob.topics = ["love"]
        self.bob.save()
        invite(self.q)
        post(self.b, "log", name="visit")
        post(self.b, "log", name="question_open", entry=self.q)
        lid = write(self.b, "letter", self.q, locale="en").json()["id"]
        write(self.a, "note", lid)
        react(self.a, lid, "thanks", reason="new")
        write(self.a)
        demo = write(self.c).json()["id"]
        Entry.objects.filter(pk=demo).update(demo=True)
        write(self.a, "letter", demo)
        start = now - timedelta(minutes=5)
        summary = report(start, now + timedelta(days=15))
        self.assertEqual(summary["supply"]["coverage_24h"], {"0": 1, "1": 1, "2": 0, "3+": 0})
        self.assertEqual(summary["response"]["asker_follow_up"]["n"], 1)
        self.assertEqual(summary["response"]["cross_language_new_perspective"]["n"], 1)
        arm = summary["invites"]["arms"][self.bob.variant]
        self.assertEqual(arm["awaiting_review"], 1)
        self.assertEqual(arm["qualified_rate"]["n"], 0)
        for i in range(2):
            Review.objects.create(
                reviewer=get_user_model().objects.create(username=str(i)),
                letter_id=lid,
                specific=True,
            )
        summary = report(start, now + timedelta(days=15))
        self.assertEqual(summary["invites"]["arms"][self.bob.variant]["qualified_rate"]["n"], 1)
        self.assertEqual(summary["curiosity"]["opened_another_question_without_asking"]["n"], 1)
        self.assertNotIn("每一次", json.dumps(summary, ensure_ascii=False))

    @override_settings(AI_ENABLED=True, AI_MODEL="fixture", AI_URL="https://ai.invalid/")
    @patch("letters.matching.httpx.post")
    def test_translation_does_not_replace_original(self, remote):
        remote.return_value.json.return_value = {
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "zh-Hant": {"title": "譯文", "body": "翻譯內文"},
                                "signals": ["career", "unknown"],
                            }
                        )
                    }
                }
            ]
        }
        q = write(self.b, locale="en", title="Would you do it?", body="A story").json()["id"]
        row = self.a.get("/api/entries/" + q).json()["question"]
        self.assertEqual(row["title"], "譯文")
        self.assertEqual(row["original"]["body"], "A story")
        self.assertEqual(Entry.objects.get(pk=q).signals, ["career"])
        remote.side_effect = httpx.TimeoutException("timeout")
        self.assertEqual(prepare("Title", "Body", "en"), ([], {}))
