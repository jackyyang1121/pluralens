from datetime import date, datetime, time, timedelta

from django.conf import settings
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.http import HttpResponseBadRequest, JsonResponse
from django.shortcuts import render
from django.utils import timezone

from .management.commands.pilot_metrics import report


def pilot(request):
    if not request.user.has_perm("letters.view_event"):
        raise PermissionDenied
    raw = request.GET.get("start", settings.PILOT_START)
    today = timezone.localdate()
    try:
        day = date.fromisoformat(raw) if raw else today - timedelta(days=13)
    except ValueError:
        return HttpResponseBadRequest("使用 YYYY-MM-DD")
    if day > today:
        return HttpResponseBadRequest("請選已開始的觀察區間。")
    data = report(timezone.make_aware(datetime.combine(day, time.min)), timezone.now())
    if request.GET.get("format") == "json":
        return JsonResponse(data, json_dumps_params={"indent": 2})
    rates = [
        ("未提問但有讀別人的問題", data["curiosity"]["opened_another_question_without_asking"]),
        ("看到問題後讀到回信末段", data["curiosity"]["read_to_end_after_impression"]),
        ("收信後讀到末段", data["response"]["asker_read"]),
        ("收信後主動追問", data["response"]["asker_follow_up"]),
        ("首次回信發生在自己收信之後", data["response"]["first_answer_after_receiving"]),
        ("跨語回信帶來新觀點", data["response"]["cross_language_new_perspective"]),
        ("兩個以上獲感謝的不同觀點", data["supply"]["two_useful_perspectives"]),
        ("前 10% 回信者貢獻的信件", data["supply"]["top_decile_share"]),
        ("第二週回訪", data["week_two"]["visited"]),
        ("首週沒有提問，第二週仍回訪", data["week_two"]["visited_without_asking"]),
        ("首週回信者第二週再次回信", data["week_two"]["repeat_writers"]),
    ]
    rows = [
        (name, value["n"], value["of"], f"{100 * value['rate']:.1f}%" if value["of"] else "—")
        for name, value in rates
    ]
    return render(
        request,
        "admin/pilot.html",
        {
            **admin.site.each_context(request),
            "title": "兩週問答實驗",
            "start": day.isoformat(),
            "last": day + timedelta(days=13),
            "today": today.isoformat(),
            "data": data,
            "rows": rows,
            "coverage": [
                ("全部回信", data["supply"]["coverage_24h"]),
                ("兩位評讀者確認切題", data["supply"]["qualified_coverage_24h"]),
                ("扣除前 10% 回信者", data["supply"]["coverage_without_top_decile"]),
            ],
        },
    )
