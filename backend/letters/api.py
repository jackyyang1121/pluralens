import hashlib
import json
import re
from functools import wraps
from uuid import UUID

from django.core.cache import cache
from django.core.exceptions import ObjectDoesNotExist, RequestDataTooBig
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from .models import Event, Member


class Problem(Exception):
    def __init__(self, code="invalid", status=400):
        self.code, self.status = code, status


def check(value, code="invalid", status=400):
    if not value:
        raise Problem(code, status)


def uid(value):
    try:
        return UUID(str(value))
    except ValueError:
        raise Problem() from None


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def limit(key, maximum, seconds=60):
    key = "letters:" + digest(key)
    if not cache.add(key, 1, seconds):
        try:
            check(cache.incr(key) <= maximum, "slow_down", 429)
        except ValueError:
            pass


def field(data, name, length, required=False, choices=None):
    text = data.get(name, "")
    check(isinstance(text, str))
    text = text.strip()
    check(
        len(text) <= length
        and (text or not required)
        and not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]", text)
    )
    check(choices is None or text in choices)
    return text


def event(request, name, entry=None, source=""):
    Event.objects.create(
        member=request.member, visit=request.visit, name=name, entry=entry, source=source
    )


def endpoint(*methods, public=False):
    def decorate(view):
        @csrf_exempt  # Bearer only. No cookie/session authentication on these routes.
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            status = 200
            try:
                check(request.method in methods, "method", 405)
                request.data = {}
                if request.method in ("POST", "PATCH", "PUT"):
                    check(request.content_type == "application/json", "content_type", 415)
                    request.data = json.loads(request.body)
                    check(isinstance(request.data, dict))
                visit = request.headers.get("X-Visit")
                request.visit = uid(visit) if visit else None
                if not public:
                    header = request.headers.get("Authorization", "")
                    check(header.startswith("Bearer "), "identity", 401)
                    token = header.removeprefix("Bearer ")
                    check(40 <= len(token) <= 100, "identity", 401)
                    request.member = Member.objects.filter(
                        token_hash=digest(token), demo=False
                    ).first()
                    check(request.member, "identity", 401)
                    check(not request.member.suspended, "suspended", 403)
                    if request.method != "GET":
                        limit(str(request.member.id), 180)
                result = view(request, *args, **kwargs)
            except Problem as e:
                result, status = {"error": e.code}, e.status
            except ObjectDoesNotExist:
                result, status = {"error": "missing"}, 404
            except (json.JSONDecodeError, UnicodeError, RequestDataTooBig):
                result, status = {"error": "invalid"}, 400
            response = JsonResponse(result, status=status)
            response["Cache-Control"] = "private, no-store"
            return response

        return wrapped

    return decorate
