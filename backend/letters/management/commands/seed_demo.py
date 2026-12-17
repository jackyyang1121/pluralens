"""Opt-in fixtures only. Never run on deploy or invent members in a live pilot."""

from datetime import timedelta
from uuid import NAMESPACE_DNS, uuid5

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from letters.api import digest
from letters.management.sample_text import EN, JA
from letters.models import Entry, Mark, Member

# topic, stamp, place, zh title, body, replies [(signature, place, body)]
SAMPLE = [
    (
        "love",
        4,
        "日本・東京",
        "如果我不再主動，我們還會見面嗎？",
        "交往兩年，每次見面都很開心。回家的路上，他也總是先牽我的手。可是，每一次約見面的人都是我。\n\n上次分開前，我跟他說「下次換你約我喔」。他笑著說好。\n\n今天是第十九天了。你也試過忍住不主動約對方嗎？後來怎麼了？",
        [
            (
                "也曾經等過的人",
                "台灣・台中",
                "我等了三個禮拜。最後我問他，這幾個星期五你都在幹嘛？\n\n他說，沒幹嘛，都空下來了，想說妳要約我。\n\n因為我輪班，只有我知道哪天能休。他以為留出每個星期五，就是他在主動。後來我們把班表貼在冰箱上，畫圈的那天換他排。",
            ),
            (
                "以前很少主動約人的人",
                "加拿大・溫哥華",
                "以前我就是那個每次被約都很開心的人。分開以後我才承認，我很喜歡有人想見我的感覺。\n\n可是真的有一個空下來的晚上，我想到的第一個人很少是她。",
            ),
            (
                "把想念說出口的人",
                "日本・京都",
                "我也試過不再聯絡。到了第十天，我還是打了電話。那天第一次說出「我也想感覺到自己被期待」。原來這句話，比「換你約我」更接近我想說的。",
            ),
        ],
    ),
    (
        "work",
        0,
        "台灣・台北",
        "離開一份很穩定的工作後，你後悔過嗎？",
        "在同一間公司待了七年，最近卻常常在想，如果現在不離開，十年後的我會怎麼看今天？",
        [
            (
                "離開銀行的那年",
                "新加坡",
                "離職後的第一個發薪日，我還是打開了銀行的 App。看著沒有變動的數字，才真的感到害怕。三年後我又回到銀行，但這次我知道我要什麼樣的生活。",
            ),
            (
                "留下來的人",
                "台灣・新竹",
                "我跟主管談了四天工作制，星期五到朋友的工作室幫忙。半年後我很慶幸自己沒有把喜歡的事變成唯一的收入。",
            ),
        ],
    ),
    (
        "love",
        1,
        "韓國・首爾",
        "你有沒有很愛一個人，卻還是選擇離開？",
        "我們都沒有做錯什麼，只是對未來的想像越來越不一樣。你是在哪個瞬間下定決心的？",
        [
            (
                "各自遠行的人",
                "香港",
                "她說希望老了能走路去看姊姊。我那時才懂，我想搬去的那座城市，對她來說是要離開家人。",
            ),
            (
                "搬了兩次家的人",
                "澳洲・墨爾本",
                "打包的時候，我把書放進兩個箱子，發現自己一點都不想把它們拆開。那天晚上我們就把話說清楚了。",
            ),
            (
                "一直記得那個夏天",
                "台灣・高雄",
                "有一次散步時聊到生小孩，我才聽懂他說的「以後」其實是「不會」。",
            ),
        ],
    ),
    (
        "life",
        2,
        "法國・巴黎",
        "一個人在陌生的城市，多久才會有家的感覺？",
        "搬來這裡快一年了。白天有工作也有朋友，但每到晚上，還是會想念家附近的那間小店。",
        [
            (
                "熟客",
                "葡萄牙・里斯本",
                "樓下咖啡店第一次沒問就端來我常點的那杯，還多給了一顆餅乾。那一天我忽然感覺，這裡也有一個人認得我。",
            ),
        ],
    ),
    (
        "friends",
        3,
        "葡萄牙・里斯本",
        "長大後，還能交到像學生時代那樣的朋友嗎？",
        "好久沒有那種只傳一句「要吃飯嗎」就能見面的朋友了。你跟最近認識的好朋友是怎麼熟起來的？",
        [],
    ),
    (
        "family",
        6,
        "日本・大阪",
        "哪一刻，你第一次發現爸媽也會害怕？",
        "爸爸打來問手機怎麼設定，掛電話前他忽然說了一句，以後我都要麻煩你了。",
        [
            (
                "陪媽媽搭車的人",
                "台灣・嘉義",
                "有一次捷運換線，她拉住了我的衣角。跟三歲的我拉著她的衣角一模一樣。",
            ),
        ],
    ),
    (
        "self",
        8,
        "紐西蘭・奧克蘭",
        "如果不用向任何人證明自己，你會怎麼生活？",
        "上個月第一次一個人旅行，才發現我連休假都在想，這件事講給別人聽夠不夠精彩。",
        [],
    ),
    (
        "life",
        7,
        "芬蘭・赫爾辛基",
        "離開家鄉這麼久，你還想回去嗎？",
        "每次回家都覺得街道變小了，但每次要走，又會在車站多坐一會兒。",
        [
            (
                "回家第三年",
                "台灣・花蓮",
                "我回來之後做的第一件事，是在家附近租了一間自己的房子。能一起吃晚餐，又能關上自己的門，對我們剛剛好。",
            ),
        ],
    ),
    (
        "love",
        5,
        "英國・倫敦",
        "遠距離的日子裡，你們怎麼分享日常？",
        "隔了八個小時的時差。想一起做點什麼，又不想每天都只是盯著螢幕。",
        [],
    ),
    (
        "self",
        4,
        "日本・橫濱",
        "你保留了哪個很小，卻讓你快樂的習慣？",
        "最近每天上班前提早一站下車，沿著河堤慢慢走。那十五分鐘好像只屬於我。",
        [],
    ),
]

ORIGINALS = {
    (0, 0): (
        "ja",
        "私から誘うのをやめたら、もう会えなくなるのかな。",
        "付き合って２年。会うといつも楽しいし、帰り道は必ず彼のほうから手をつないでくれる。でも、会おうって言うのはいつも私。\n\nこの前、別れ際に「今度はそっちから誘ってね」って言ったら、笑って「うん」って。\n\n今日で１９日目。私と同じように、自分から誘うのをやめてみた人、いますか？ その後どうなりましたか？",
    ),
    (0, 2): (
        "en",
        "I rarely made plans",
        "I was the person who was always happy to be invited. Only after we split did I admit how much I loved the feeling of being wanted.\n\nBut when I had a free evening, she was rarely the first person I thought of.",
    ),
    (0, 3): (
        "ja",
        "寂しいと言えた人",
        "私も連絡をやめてみた。十日目にやっぱり電話して、初めて「私も会いたいと思ってもらいたい」と言えた。「今度は誘ってね」より、ずっと言いたかったことに近かった。",
    ),
    (3, 0): (
        "en",
        "How long did it take to feel at home in a new city?",
        "I've lived here for almost a year. I have work and friends during the day, but at night I still miss the little shop near my old home.",
    ),
    (5, 0): (
        "ja",
        "親も怖いと感じるんだと、初めて思ったのはいつ？",
        "スマホの設定について父から電話が来た。切る直前に「これからはお前に頼ることになるな」と言われた。",
    ),
}


class Command(BaseCommand):
    help = "Add the labelled fictional collection to a local development database"

    @transaction.atomic
    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("Local development only")
        now = timezone.now()
        people = [
            Member.objects.get_or_create(token_hash=digest(f"demo-{i}"), demo=True)[0]
            for i in range(48)
        ]
        for i, (topic, stamp, place, title, body, letters) in enumerate(SAMPLE):
            q = None
            for j, (heading, city, text) in enumerate([(title, place, body), *letters]):
                translations = {}
                locale = "zh-Hant"
                if (i, j) in ORIGINALS:
                    translations[locale] = {"title": heading, "body": text}
                    locale, heading, text = ORIGINALS[i, j]
                for target, texts in (("en", EN), ("ja", JA)):
                    if locale != target:
                        t, b = texts[i, j]
                        translations[target] = {"title": t, "body": b}
                e, created = Entry.objects.get_or_create(
                    id=uuid5(NAMESPACE_DNS, f"pluralens.sample.{i}.{j}"),
                    defaults=dict(
                        kind="letter" if j else "question",
                        topic=topic,
                        parent=q,
                        author=people[i + j * 10],
                        demo=True,
                        title=heading,
                        place=city,
                        body=text,
                        stamp=(stamp + j) % 9,
                        featured=i == j == 0,
                        locale=locale,
                        translations=translations,
                        created_at=now
                        - timedelta(
                            minutes=[210, 38, 80, 142, 193, 312, 451, 770, 900, 1440][i] - j * 10
                        ),
                    ),
                )
                if not created and e.demo and e.translations != translations:
                    e.translations = translations
                    e.save(update_fields=["translations"])
                if j == 0:
                    q = e
                count = [36, 24, 18, 12, 7, 11, 5, 6, 9, 4][i] if not j else 13 - j * 3
                Mark.objects.bulk_create(
                    [
                        Mark(member=p, entry=e, kind="heart")
                        for p in people[-count:]
                        if p != e.author
                    ],
                    ignore_conflicts=True,
                )
        self.stdout.write("Local examples ready. Demo members are excluded from metrics.")
