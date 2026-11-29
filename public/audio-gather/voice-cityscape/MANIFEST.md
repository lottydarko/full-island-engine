# MANIFEST — Cityscape voice library (ARCHIVE)

Recorded with Piper (local), ru_RU medium voices ruslan / dmitri / irina, from
`audio-catalog-cityscape-2026-11-28.md`. **All masters are DRY** — no filters
baked in. The **Channel** column is the production law (Lotty, Nov 28 20:34):
Studio applies the matching filter at playback.

## Channel legend

| Tag | Playback treatment |
|---|---|
| `telecom` | Radio-comms filter (sniper banks) |
| `broadcast` | Broadcast / car-radio filter (radio news) |
| `station-pa` | Station public-address filter (train announcements) |
| `loudspeaker` | Megaphone / loudspeaker filter (police) |
| `natural` | Face-to-face — no channel filter; distance/interior handled at playback |
| `inner-thought` | Player quips + yelled takes. Treatment: reverb gutted (none / next-to-none), compression, transients softened, unpleasant frequencies cut → cozy, warm, smooth vocal buried in the mix, like hearing yourself think |
| `inherits-at-stitch` | Fragments — take the channel of the line they are stitched into |

## Notes

- Quips (Q banks) recorded at length-scale 0.943 (speed 1.06), matching the
  existing 24 survival quips; catalog punctuation/pauses preserved (thought cadence).
- Yelled emotion takes (`take = yelled`, `_YELL` suffix): combat banks
  wave_start / kill_streak / damage / low_health — CAPS text with "!",
  length-scale 0.88, ruslan, channel `inner-thought`. Calm takes remain the defaults.
- Lines marked `slot` contain a [STATION]/[PLACE] template slot, recorded as a
  pause; the slot is filled by fragment stitching at runtime.
- Totals: 471 recordings — ruslan 167, dmitri 166, irina 138
  (457 catalog recordings + 14 yelled emotion takes).

| File | Bank | # | Voice | Channel | Take | Russian | English subtitle |
|---|---|---|---|---|---|---|---|
| B1/B1_01.wav | B1 | 1 | ruslan | natural | calm | Всё цело? Хорошо. Вот деньги. | All there? Good. Here's the money. |
| B1/B1_02.wav | B1 | 2 | ruslan | natural | calm | Считай при мне. Как положено. | Count it in front of me. Properly. |
| B1/B1_03.wav | B1 | 3 | ruslan | natural | calm | С тобой приятно работать. | You're good to work with. |
| B1/B1_04.wav | B1 | 4 | ruslan | natural | calm | Передай своим: всё чисто. | Tell your people: all clean. |
| B2/B2_01.wav | B2 | 1 | ruslan | natural | calm | Эй. У тебя есть то, что мне надо? | Hey. You got what I need? |
| B2/B2_02.wav | B2 | 2 | ruslan | natural | calm | Пройдёмся. Разговор короткий. | Walk with me. Short talk. |
| B2/B2_03.wav | B2 | 3 | ruslan | natural | calm | Я видел, как ты смотришь. Продаёшь? | I saw how you look. You selling? |
| B2/B2_04.wav | B2 | 4 | ruslan | natural | calm | Не здесь. За угол. | Not here. Around the corner. |
| B2/B2_05.wav | B2 | 5 | ruslan | natural | calm | Деньги есть. Вопросов нет. | I have money. No questions. |
| B3/B3_01.wav | B3 | 1 | ruslan | natural | calm | Слушай, нам на вечер. Есть что-нибудь? | Listen, it's for tonight. Got anything? |
| B3/B3_02.wav | B3 | 2 | ruslan | natural | calm | Мы студенты, не полиция. Честно. | We're students, not police. Honestly. |
| B3/B3_03.wav | B3 | 3 | ruslan | natural | calm | Быстрее, нас ждут. | Faster, they're waiting for us. |
| B4/B4_01.wav | B4 | 1 | irina | natural | calm | Мне как обычно. Ты знаешь. | The usual for me. You know. |
| B4/B4_02.wav | B4 | 2 | irina | natural | calm | Тихо. Без имён. | Quiet. No names. |
| B4/B4_03.wav | B4 | 3 | irina | natural | calm | Заплачу сейчас. Остальное — потом. | I'll pay now. The rest — later. |
| B5/B5_01.wav | B5 | 1 | ruslan | natural | calm | А теперь — всё сюда. И деньги тоже. | Now — everything here. The money too. |
| B5/B5_02.wav | B5 | 2 | ruslan | natural | calm | Ты правда думал, что так просто? | You really thought it'd be that simple? |
| B5/B5_03.wav | B5 | 3 | ruslan | natural | calm | Ребята. Он наш. | Boys. He's ours. |
| B5/B5_04.wav | B5 | 4 | ruslan | natural | calm | Сумку на землю. Медленно. | Bag on the ground. Slowly. |
| B6/B6_01.wav | B6 | 1 | dmitri | natural | calm | Здесь не хватает. Я что, слепой? | It's short. What, am I blind? |
| B6/B6_02.wav | B6 | 2 | dmitri | natural | calm | Пересчитай. При мне. | Recount it. In front of me. |
| B6/B6_03.wav | B6 | 3 | dmitri | natural | calm | Короткий счёт — короткие разговоры. | Short count — short talk. |
| C1a/C1a_01.wav | C1a | 1 | ruslan | natural | calm | Слышал, на Заводской опять ночная смена. | Heard the night shift's on again at Zavodskaya. |
| C1a/C1a_02.wav | C1a | 2 | ruslan | natural | calm | Поезд через пять минут. Успею. | Train in five minutes. I'll make it. |
| C1a/C1a_03.wav | C1a | 3 | ruslan | natural | calm | Холодно сегодня. Как всегда. | Cold today. As always. |
| C1a/C1a_04.wav | C1a | 4 | ruslan | natural | calm | Куплю хлеба на обратном пути. | I'll buy bread on the way back. |
| C1b/C1b_01.wav | C1b | 1 | irina | natural | calm | Смотри, какие огни. Красиво, правда? | Look at the lights. Beautiful, isn't it? |
| C1b/C1b_02.wav | C1b | 2 | irina | natural | calm | Мне до Университетской. Две остановки. | I'm going to Universitetskaya. Two stops. |
| C1b/C1b_03.wav | C1b | 3 | irina | natural | calm | Он обещал позвонить. Не позвонил. | He promised to call. He didn't. |
| C1b/C1b_04.wav | C1b | 4 | irina | natural | calm | Завтра рано вставать. Как всегда. | Early start tomorrow. As always. |
| C2a/C2a_01.wav | C2a | 1 | ruslan | natural | calm | Стреляют! Бегите! | Shooting! Run! |
| C2a/C2a_02.wav | C2a | 2 | ruslan | natural | calm | Внутрь! Все внутрь! | Inside! Everyone inside! |
| C2a/C2a_03.wav | C2a | 3 | ruslan | natural | calm | Не стой! Беги! | Don't stand there! Run! |
| C2b/C2b_01.wav | C2b | 1 | irina | natural | calm | Боже мой. Боже мой. Бежим! | Oh God. Oh God. Run! |
| C2b/C2b_02.wav | C2b | 2 | irina | natural | calm | Ребёнка! Держи ребёнка! | The child! Hold the child! |
| C2b/C2b_03.wav | C2b | 3 | irina | natural | calm | Туда! В подъезд! | There! Into the doorway! |
| C3a/C3a_01.wav | C3a | 1 | irina | natural | calm | Что это было? Что это было?! | What was that? What was that?! |
| C3a/C3a_02.wav | C3a | 2 | irina | natural | calm | Там люди были. Там были люди. | There were people there. There were people. |
| C3a/C3a_03.wav | C3a | 3 | irina | natural | calm | Я видела вспышку. Потом — ничего. | I saw a flash. Then — nothing. |
| C3b/C3b_01.wav | C3b | 1 | ruslan | natural | calm | Взорвалось. У самой станции. | It blew up. Right by the station. |
| C3b/C3b_02.wav | C3b | 2 | ruslan | natural | calm | Все назад! Может быть ещё! | Everyone back! There could be more! |
| C4a/C4a_01.wav | C4a | 1 | irina | natural | calm | Этот человек… он шёл за мной от самой станции. | That man… he followed me from the station. |
| C4a/C4a_02.wav | C4a | 2 | irina | natural | calm | Не смотри. Просто иди быстрее. | Don't look. Just walk faster. |
| C4b/C4b_01.wav | C4b | 1 | ruslan | natural | calm | Третий раз вижу эту машину. Третий. | Third time I've seen that car. Third. |
| C4b/C4b_02.wav | C4b | 2 | ruslan | natural | calm | У меня такое чувство… ладно, неважно. | I have this feeling… forget it, never mind. |
| C5a/C5a_01.wav | C5a | 1 | ruslan | natural | calm | Эй! Это моя машина! | Hey! That's my car! |
| C5a/C5a_02.wav | C5a | 2 | ruslan | natural | calm | Ладно, ладно! Забирай! Только не бей! | Okay, okay! Take it! Just don't hit me! |
| C5a/C5a_03.wav | C5a | 3 | ruslan | natural | calm | Ты с ума сошёл? На людях! | Are you insane? In front of everyone! |
| C5b/C5b_01.wav | C5b | 1 | irina | natural | calm | Отпусти! Помогите! | Let go! Help! |
| C5b/C5b_02.wav | C5b | 2 | irina | natural | calm | Бери машину. Только отпусти руку. | Take the car. Just let go of my arm. |
| C6a/C6a_01.wav | C6a | 1 | irina | natural | calm | Тот мужчина оставил сумку и ушёл. Быстро ушёл. | That man left a bag and walked away. Walked away fast. |
| C6a/C6a_02.wav | C6a | 2 | irina | natural | calm | Он оглядывался. Всё время оглядывался. | He kept looking back. The whole time. |
| C6b/C6b_01.wav | C6b | 1 | ruslan | natural | calm | Эй, ты! Сумка! Ты забыл сумку! | Hey, you! The bag! You forgot your bag! |
| C6b/C6b_02.wav | C6b | 2 | ruslan | natural | calm | Странный тип. Руки тряслись. | Strange guy. His hands were shaking. |
| D1/D1_01.wav | D1 | 1 | dmitri | natural | calm | Чего надо? Говори быстро. | What do you need? Talk fast. |
| D1/D1_02.wav | D1 | 2 | dmitri | natural | calm | Я тебя знаю. Подходи, не стой столбом. | I know you. Come here, don't stand there. |
| D1/D1_03.wav | D1 | 3 | dmitri | natural | calm | Товар есть. Вопрос — есть ли у тебя деньги. | There's product. The question is whether you have money. |
| D1/D1_04.wav | D1 | 4 | dmitri | natural | calm | Не светись. Сюда. | Don't draw eyes. Over here. |
| D1/D1_05.wav | D1 | 5 | dmitri | natural | calm | Говори тише, улица слушает. | Keep it down, the street listens. |
| D2/D2_01.wav | D2 | 1 | dmitri | natural | calm | Своим — лучший товар. Забирай. | For our own — the best product. Take it. |
| D2/D2_02.wav | D2 | 2 | dmitri | natural | calm | Тебе я верю на слово. Пока что. | I take your word. For now. |
| D2/D2_03.wav | D2 | 3 | dmitri | natural | calm | Приходи ещё. Для тебя всегда открыто. | Come again. Always open for you. |
| D2/D2_04.wav | D2 | 4 | dmitri | natural | calm | Хорошую цену дам. Ты заслужил. | I'll give you a good price. You earned it. |
| D3/D3_01.wav | D3 | 1 | dmitri | natural | calm | Сначала деньги. Потом разговоры. | Money first. Then talk. |
| D3/D3_02.wav | D3 | 2 | dmitri | natural | calm | Я тебя не знаю. И знать не хочу. | I don't know you. And I don't want to. |
| D3/D3_03.wav | D3 | 3 | dmitri | natural | calm | Один неверный шаг — и ты отсюда не уйдёшь. | One wrong move and you don't walk away from here. |
| D3/D3_04.wav | D3 | 4 | dmitri | natural | calm | Цену назвал. Торг здесь не живёт. | I named the price. Haggling doesn't live here. |
| D4/D4_01.wav | D4 | 1 | dmitri | natural | calm | Тебе здесь не продают. Уходи. | Nobody sells to you here. Leave. |
| D4/D4_02.wav | D4 | 2 | dmitri | natural | calm | Твои деньги здесь не деньги. | Your money isn't money here. |
| D4/D4_03.wav | D4 | 3 | dmitri | natural | calm | Дверь закрыта. Для тебя — навсегда. | The door is closed. For you — for good. |
| D5/D5_01.wav | D5 | 1 | dmitri | natural | calm | Цена — как для всех. Скидок нет. | The price is the price. No discounts. |
| D5/D5_02.wav | D5 | 2 | dmitri | natural | calm | Бери или оставь. Других ждут. | Take it or leave it. Others are waiting. |
| D5/D5_03.wav | D5 | 3 | dmitri | natural | calm | За качество платят. Хочешь дешевле — иди к конкурентам. | Quality costs. Want cheaper — go to the competition. |
| D5/D5_04.wav | D5 | 4 | dmitri | natural | calm | Ладно. Один раз. Никому не рассказывай. | Fine. One time. Tell no one. |
| F-CONNECT/irina/F-CONNECT_01.wav | F-CONNECT | 1 | irina | inherits-at-stitch | calm | у | at / near |
| F-CONNECT/irina/F-CONNECT_02.wav | F-CONNECT | 2 | irina | inherits-at-stitch | calm | возле | near |
| F-CONNECT/irina/F-CONNECT_03.wav | F-CONNECT | 3 | irina | inherits-at-stitch | calm | рядом с | next to |
| F-CONNECT/irina/F-CONNECT_04.wav | F-CONNECT | 4 | irina | inherits-at-stitch | calm | сообщают | it is reported |
| F-CONNECT/irina/F-CONNECT_05.wav | F-CONNECT | 5 | irina | inherits-at-stitch | calm | по словам очевидцев | according to witnesses |
| F-CONNECT/irina/F-CONNECT_06.wav | F-CONNECT | 6 | irina | inherits-at-stitch | calm | в районе | in the district of |
| F-FAM/ruslan/F-FAM_01.wav | F-FAM | 1 | ruslan | inherits-at-stitch | calm | семья | the family |
| F-FAM/dmitri/F-FAM_01.wav | F-FAM | 1 | dmitri | inherits-at-stitch | calm | семья | the family |
| F-FAM/ruslan/F-FAM_02.wav | F-FAM | 2 | ruslan | inherits-at-stitch | calm | свои | our own |
| F-FAM/dmitri/F-FAM_02.wav | F-FAM | 2 | dmitri | inherits-at-stitch | calm | свои | our own |
| F-FAM/ruslan/F-FAM_03.wav | F-FAM | 3 | ruslan | inherits-at-stitch | calm | чужие | outsiders |
| F-FAM/dmitri/F-FAM_03.wav | F-FAM | 3 | dmitri | inherits-at-stitch | calm | чужие | outsiders |
| F-FAM/ruslan/F-FAM_04.wav | F-FAM | 4 | ruslan | inherits-at-stitch | calm | долг | a debt |
| F-FAM/dmitri/F-FAM_04.wav | F-FAM | 4 | dmitri | inherits-at-stitch | calm | долг | a debt |
| F-FAM/ruslan/F-FAM_05.wav | F-FAM | 5 | ruslan | inherits-at-stitch | calm | слово | a word (a promise) |
| F-FAM/dmitri/F-FAM_05.wav | F-FAM | 5 | dmitri | inherits-at-stitch | calm | слово | a word (a promise) |
| F-FAM/ruslan/F-FAM_06.wav | F-FAM | 6 | ruslan | inherits-at-stitch | calm | уважение | respect |
| F-FAM/dmitri/F-FAM_06.wav | F-FAM | 6 | dmitri | inherits-at-stitch | calm | уважение | respect |
| F-FAM/ruslan/F-FAM_07.wav | F-FAM | 7 | ruslan | inherits-at-stitch | calm | кровь | blood |
| F-FAM/dmitri/F-FAM_07.wav | F-FAM | 7 | dmitri | inherits-at-stitch | calm | кровь | blood |
| F-FAM/ruslan/F-FAM_08.wav | F-FAM | 8 | ruslan | inherits-at-stitch | calm | тишина | silence |
| F-FAM/dmitri/F-FAM_08.wav | F-FAM | 8 | dmitri | inherits-at-stitch | calm | тишина | silence |
| F-MONEY/ruslan/F-MONEY_01.wav | F-MONEY | 1 | ruslan | inherits-at-stitch | calm | рубль | ruble (1) |
| F-MONEY/dmitri/F-MONEY_01.wav | F-MONEY | 1 | dmitri | inherits-at-stitch | calm | рубль | ruble (1) |
| F-MONEY/irina/F-MONEY_01.wav | F-MONEY | 1 | irina | inherits-at-stitch | calm | рубль | ruble (1) |
| F-MONEY/ruslan/F-MONEY_02.wav | F-MONEY | 2 | ruslan | inherits-at-stitch | calm | рубля | rubles (2–4) |
| F-MONEY/dmitri/F-MONEY_02.wav | F-MONEY | 2 | dmitri | inherits-at-stitch | calm | рубля | rubles (2–4) |
| F-MONEY/irina/F-MONEY_02.wav | F-MONEY | 2 | irina | inherits-at-stitch | calm | рубля | rubles (2–4) |
| F-MONEY/ruslan/F-MONEY_03.wav | F-MONEY | 3 | ruslan | inherits-at-stitch | calm | рублей | rubles (5+) |
| F-MONEY/dmitri/F-MONEY_03.wav | F-MONEY | 3 | dmitri | inherits-at-stitch | calm | рублей | rubles (5+) |
| F-MONEY/irina/F-MONEY_03.wav | F-MONEY | 3 | irina | inherits-at-stitch | calm | рублей | rubles (5+) |
| F-MONEY/ruslan/F-MONEY_04.wav | F-MONEY | 4 | ruslan | inherits-at-stitch | calm | тысяча | thousand (nom.) |
| F-MONEY/dmitri/F-MONEY_04.wav | F-MONEY | 4 | dmitri | inherits-at-stitch | calm | тысяча | thousand (nom.) |
| F-MONEY/irina/F-MONEY_04.wav | F-MONEY | 4 | irina | inherits-at-stitch | calm | тысяча | thousand (nom.) |
| F-MONEY/ruslan/F-MONEY_05.wav | F-MONEY | 5 | ruslan | inherits-at-stitch | calm | тысячи | thousand (gen.) |
| F-MONEY/dmitri/F-MONEY_05.wav | F-MONEY | 5 | dmitri | inherits-at-stitch | calm | тысячи | thousand (gen.) |
| F-MONEY/irina/F-MONEY_05.wav | F-MONEY | 5 | irina | inherits-at-stitch | calm | тысячи | thousand (gen.) |
| F-MONEY/ruslan/F-MONEY_06.wav | F-MONEY | 6 | ruslan | inherits-at-stitch | calm | тысяч | thousands |
| F-MONEY/dmitri/F-MONEY_06.wav | F-MONEY | 6 | dmitri | inherits-at-stitch | calm | тысяч | thousands |
| F-MONEY/irina/F-MONEY_06.wav | F-MONEY | 6 | irina | inherits-at-stitch | calm | тысяч | thousands |
| F-MONEY/ruslan/F-MONEY_07.wav | F-MONEY | 7 | ruslan | inherits-at-stitch | calm | наличными | in cash |
| F-MONEY/dmitri/F-MONEY_07.wav | F-MONEY | 7 | dmitri | inherits-at-stitch | calm | наличными | in cash |
| F-MONEY/irina/F-MONEY_07.wav | F-MONEY | 7 | irina | inherits-at-stitch | calm | наличными | in cash |
| F-MONEY/ruslan/F-MONEY_08.wav | F-MONEY | 8 | ruslan | inherits-at-stitch | calm | ровно | exactly |
| F-MONEY/dmitri/F-MONEY_08.wav | F-MONEY | 8 | dmitri | inherits-at-stitch | calm | ровно | exactly |
| F-MONEY/irina/F-MONEY_08.wav | F-MONEY | 8 | irina | inherits-at-stitch | calm | ровно | exactly |
| F-MONEY/ruslan/F-MONEY_09.wav | F-MONEY | 9 | ruslan | inherits-at-stitch | calm | не хватает | is missing |
| F-MONEY/dmitri/F-MONEY_09.wav | F-MONEY | 9 | dmitri | inherits-at-stitch | calm | не хватает | is missing |
| F-MONEY/irina/F-MONEY_09.wav | F-MONEY | 9 | irina | inherits-at-stitch | calm | не хватает | is missing |
| F-MONEY/ruslan/F-MONEY_10.wav | F-MONEY | 10 | ruslan | inherits-at-stitch | calm | лишнее | extra |
| F-MONEY/dmitri/F-MONEY_10.wav | F-MONEY | 10 | dmitri | inherits-at-stitch | calm | лишнее | extra |
| F-MONEY/irina/F-MONEY_10.wav | F-MONEY | 10 | irina | inherits-at-stitch | calm | лишнее | extra |
| F-MONEY/ruslan/F-MONEY_11.wav | F-MONEY | 11 | ruslan | inherits-at-stitch | calm | половина | half |
| F-MONEY/dmitri/F-MONEY_11.wav | F-MONEY | 11 | dmitri | inherits-at-stitch | calm | половина | half |
| F-MONEY/irina/F-MONEY_11.wav | F-MONEY | 11 | irina | inherits-at-stitch | calm | половина | half |
| F-MONEY/ruslan/F-MONEY_12.wav | F-MONEY | 12 | ruslan | inherits-at-stitch | calm | всё до копейки | everything, to the kopeck |
| F-MONEY/dmitri/F-MONEY_12.wav | F-MONEY | 12 | dmitri | inherits-at-stitch | calm | всё до копейки | everything, to the kopeck |
| F-MONEY/irina/F-MONEY_12.wav | F-MONEY | 12 | irina | inherits-at-stitch | calm | всё до копейки | everything, to the kopeck |
| F-NUM/dmitri/F-NUM_01.wav | F-NUM | 1 | dmitri | inherits-at-stitch | calm | один | one |
| F-NUM/irina/F-NUM_01.wav | F-NUM | 1 | irina | inherits-at-stitch | calm | один | one |
| F-NUM/ruslan/F-NUM_01.wav | F-NUM | 1 | ruslan | inherits-at-stitch | calm | один | one |
| F-NUM/dmitri/F-NUM_02.wav | F-NUM | 2 | dmitri | inherits-at-stitch | calm | двадцать | twenty |
| F-NUM/irina/F-NUM_02.wav | F-NUM | 2 | irina | inherits-at-stitch | calm | двадцать | twenty |
| F-NUM/ruslan/F-NUM_02.wav | F-NUM | 2 | ruslan | inherits-at-stitch | calm | двадцать | twenty |
| F-NUM/dmitri/F-NUM_03.wav | F-NUM | 3 | dmitri | inherits-at-stitch | calm | два | two |
| F-NUM/irina/F-NUM_03.wav | F-NUM | 3 | irina | inherits-at-stitch | calm | два | two |
| F-NUM/ruslan/F-NUM_03.wav | F-NUM | 3 | ruslan | inherits-at-stitch | calm | два | two |
| F-NUM/dmitri/F-NUM_04.wav | F-NUM | 4 | dmitri | inherits-at-stitch | calm | тридцать | thirty |
| F-NUM/irina/F-NUM_04.wav | F-NUM | 4 | irina | inherits-at-stitch | calm | тридцать | thirty |
| F-NUM/ruslan/F-NUM_04.wav | F-NUM | 4 | ruslan | inherits-at-stitch | calm | тридцать | thirty |
| F-NUM/dmitri/F-NUM_05.wav | F-NUM | 5 | dmitri | inherits-at-stitch | calm | три | three |
| F-NUM/irina/F-NUM_05.wav | F-NUM | 5 | irina | inherits-at-stitch | calm | три | three |
| F-NUM/ruslan/F-NUM_05.wav | F-NUM | 5 | ruslan | inherits-at-stitch | calm | три | three |
| F-NUM/dmitri/F-NUM_06.wav | F-NUM | 6 | dmitri | inherits-at-stitch | calm | сорок | forty |
| F-NUM/irina/F-NUM_06.wav | F-NUM | 6 | irina | inherits-at-stitch | calm | сорок | forty |
| F-NUM/ruslan/F-NUM_06.wav | F-NUM | 6 | ruslan | inherits-at-stitch | calm | сорок | forty |
| F-NUM/dmitri/F-NUM_07.wav | F-NUM | 7 | dmitri | inherits-at-stitch | calm | четыре | four |
| F-NUM/irina/F-NUM_07.wav | F-NUM | 7 | irina | inherits-at-stitch | calm | четыре | four |
| F-NUM/ruslan/F-NUM_07.wav | F-NUM | 7 | ruslan | inherits-at-stitch | calm | четыре | four |
| F-NUM/dmitri/F-NUM_08.wav | F-NUM | 8 | dmitri | inherits-at-stitch | calm | пятьдесят | fifty |
| F-NUM/irina/F-NUM_08.wav | F-NUM | 8 | irina | inherits-at-stitch | calm | пятьдесят | fifty |
| F-NUM/ruslan/F-NUM_08.wav | F-NUM | 8 | ruslan | inherits-at-stitch | calm | пятьдесят | fifty |
| F-NUM/dmitri/F-NUM_09.wav | F-NUM | 9 | dmitri | inherits-at-stitch | calm | пять | five |
| F-NUM/irina/F-NUM_09.wav | F-NUM | 9 | irina | inherits-at-stitch | calm | пять | five |
| F-NUM/ruslan/F-NUM_09.wav | F-NUM | 9 | ruslan | inherits-at-stitch | calm | пять | five |
| F-NUM/dmitri/F-NUM_10.wav | F-NUM | 10 | dmitri | inherits-at-stitch | calm | шестьдесят | sixty |
| F-NUM/irina/F-NUM_10.wav | F-NUM | 10 | irina | inherits-at-stitch | calm | шестьдесят | sixty |
| F-NUM/ruslan/F-NUM_10.wav | F-NUM | 10 | ruslan | inherits-at-stitch | calm | шестьдесят | sixty |
| F-NUM/dmitri/F-NUM_11.wav | F-NUM | 11 | dmitri | inherits-at-stitch | calm | шесть | six |
| F-NUM/irina/F-NUM_11.wav | F-NUM | 11 | irina | inherits-at-stitch | calm | шесть | six |
| F-NUM/ruslan/F-NUM_11.wav | F-NUM | 11 | ruslan | inherits-at-stitch | calm | шесть | six |
| F-NUM/dmitri/F-NUM_12.wav | F-NUM | 12 | dmitri | inherits-at-stitch | calm | семьдесят | seventy |
| F-NUM/irina/F-NUM_12.wav | F-NUM | 12 | irina | inherits-at-stitch | calm | семьдесят | seventy |
| F-NUM/ruslan/F-NUM_12.wav | F-NUM | 12 | ruslan | inherits-at-stitch | calm | семьдесят | seventy |
| F-NUM/dmitri/F-NUM_13.wav | F-NUM | 13 | dmitri | inherits-at-stitch | calm | семь | seven |
| F-NUM/irina/F-NUM_13.wav | F-NUM | 13 | irina | inherits-at-stitch | calm | семь | seven |
| F-NUM/ruslan/F-NUM_13.wav | F-NUM | 13 | ruslan | inherits-at-stitch | calm | семь | seven |
| F-NUM/dmitri/F-NUM_14.wav | F-NUM | 14 | dmitri | inherits-at-stitch | calm | восемьдесят | eighty |
| F-NUM/irina/F-NUM_14.wav | F-NUM | 14 | irina | inherits-at-stitch | calm | восемьдесят | eighty |
| F-NUM/ruslan/F-NUM_14.wav | F-NUM | 14 | ruslan | inherits-at-stitch | calm | восемьдесят | eighty |
| F-NUM/dmitri/F-NUM_15.wav | F-NUM | 15 | dmitri | inherits-at-stitch | calm | восемь | eight |
| F-NUM/irina/F-NUM_15.wav | F-NUM | 15 | irina | inherits-at-stitch | calm | восемь | eight |
| F-NUM/ruslan/F-NUM_15.wav | F-NUM | 15 | ruslan | inherits-at-stitch | calm | восемь | eight |
| F-NUM/dmitri/F-NUM_16.wav | F-NUM | 16 | dmitri | inherits-at-stitch | calm | девяносто | ninety |
| F-NUM/irina/F-NUM_16.wav | F-NUM | 16 | irina | inherits-at-stitch | calm | девяносто | ninety |
| F-NUM/ruslan/F-NUM_16.wav | F-NUM | 16 | ruslan | inherits-at-stitch | calm | девяносто | ninety |
| F-NUM/dmitri/F-NUM_17.wav | F-NUM | 17 | dmitri | inherits-at-stitch | calm | девять | nine |
| F-NUM/irina/F-NUM_17.wav | F-NUM | 17 | irina | inherits-at-stitch | calm | девять | nine |
| F-NUM/ruslan/F-NUM_17.wav | F-NUM | 17 | ruslan | inherits-at-stitch | calm | девять | nine |
| F-NUM/dmitri/F-NUM_18.wav | F-NUM | 18 | dmitri | inherits-at-stitch | calm | сто | one hundred |
| F-NUM/irina/F-NUM_18.wav | F-NUM | 18 | irina | inherits-at-stitch | calm | сто | one hundred |
| F-NUM/ruslan/F-NUM_18.wav | F-NUM | 18 | ruslan | inherits-at-stitch | calm | сто | one hundred |
| F-NUM/dmitri/F-NUM_19.wav | F-NUM | 19 | dmitri | inherits-at-stitch | calm | десять | ten |
| F-NUM/irina/F-NUM_19.wav | F-NUM | 19 | irina | inherits-at-stitch | calm | десять | ten |
| F-NUM/ruslan/F-NUM_19.wav | F-NUM | 19 | ruslan | inherits-at-stitch | calm | десять | ten |
| F-NUM/dmitri/F-NUM_20.wav | F-NUM | 20 | dmitri | inherits-at-stitch | calm | двести | two hundred |
| F-NUM/irina/F-NUM_20.wav | F-NUM | 20 | irina | inherits-at-stitch | calm | двести | two hundred |
| F-NUM/ruslan/F-NUM_20.wav | F-NUM | 20 | ruslan | inherits-at-stitch | calm | двести | two hundred |
| F-NUM/dmitri/F-NUM_21.wav | F-NUM | 21 | dmitri | inherits-at-stitch | calm | одиннадцать | eleven |
| F-NUM/irina/F-NUM_21.wav | F-NUM | 21 | irina | inherits-at-stitch | calm | одиннадцать | eleven |
| F-NUM/dmitri/F-NUM_22.wav | F-NUM | 22 | dmitri | inherits-at-stitch | calm | триста | three hundred |
| F-NUM/irina/F-NUM_22.wav | F-NUM | 22 | irina | inherits-at-stitch | calm | триста | three hundred |
| F-NUM/dmitri/F-NUM_23.wav | F-NUM | 23 | dmitri | inherits-at-stitch | calm | двенадцать | twelve |
| F-NUM/irina/F-NUM_23.wav | F-NUM | 23 | irina | inherits-at-stitch | calm | двенадцать | twelve |
| F-NUM/dmitri/F-NUM_24.wav | F-NUM | 24 | dmitri | inherits-at-stitch | calm | четыреста | four hundred |
| F-NUM/irina/F-NUM_24.wav | F-NUM | 24 | irina | inherits-at-stitch | calm | четыреста | four hundred |
| F-NUM/dmitri/F-NUM_25.wav | F-NUM | 25 | dmitri | inherits-at-stitch | calm | тринадцать | thirteen |
| F-NUM/irina/F-NUM_25.wav | F-NUM | 25 | irina | inherits-at-stitch | calm | тринадцать | thirteen |
| F-NUM/dmitri/F-NUM_26.wav | F-NUM | 26 | dmitri | inherits-at-stitch | calm | пятьсот | five hundred |
| F-NUM/irina/F-NUM_26.wav | F-NUM | 26 | irina | inherits-at-stitch | calm | пятьсот | five hundred |
| F-NUM/dmitri/F-NUM_27.wav | F-NUM | 27 | dmitri | inherits-at-stitch | calm | четырнадцать | fourteen |
| F-NUM/irina/F-NUM_27.wav | F-NUM | 27 | irina | inherits-at-stitch | calm | четырнадцать | fourteen |
| F-NUM/dmitri/F-NUM_28.wav | F-NUM | 28 | dmitri | inherits-at-stitch | calm | шестьсот | six hundred |
| F-NUM/irina/F-NUM_28.wav | F-NUM | 28 | irina | inherits-at-stitch | calm | шестьсот | six hundred |
| F-NUM/ruslan/F-NUM_28.wav | F-NUM | 28 | ruslan | inherits-at-stitch | calm | шестьсот | six hundred |
| F-NUM/dmitri/F-NUM_29.wav | F-NUM | 29 | dmitri | inherits-at-stitch | calm | пятнадцать | fifteen |
| F-NUM/irina/F-NUM_29.wav | F-NUM | 29 | irina | inherits-at-stitch | calm | пятнадцать | fifteen |
| F-NUM/ruslan/F-NUM_29.wav | F-NUM | 29 | ruslan | inherits-at-stitch | calm | пятнадцать | fifteen |
| F-NUM/dmitri/F-NUM_30.wav | F-NUM | 30 | dmitri | inherits-at-stitch | calm | семьсот | seven hundred |
| F-NUM/irina/F-NUM_30.wav | F-NUM | 30 | irina | inherits-at-stitch | calm | семьсот | seven hundred |
| F-NUM/ruslan/F-NUM_30.wav | F-NUM | 30 | ruslan | inherits-at-stitch | calm | семьсот | seven hundred |
| F-NUM/dmitri/F-NUM_31.wav | F-NUM | 31 | dmitri | inherits-at-stitch | calm | шестнадцать | sixteen |
| F-NUM/irina/F-NUM_31.wav | F-NUM | 31 | irina | inherits-at-stitch | calm | шестнадцать | sixteen |
| F-NUM/ruslan/F-NUM_31.wav | F-NUM | 31 | ruslan | inherits-at-stitch | calm | шестнадцать | sixteen |
| F-NUM/dmitri/F-NUM_32.wav | F-NUM | 32 | dmitri | inherits-at-stitch | calm | восемьсот | eight hundred |
| F-NUM/irina/F-NUM_32.wav | F-NUM | 32 | irina | inherits-at-stitch | calm | восемьсот | eight hundred |
| F-NUM/ruslan/F-NUM_32.wav | F-NUM | 32 | ruslan | inherits-at-stitch | calm | восемьсот | eight hundred |
| F-NUM/dmitri/F-NUM_33.wav | F-NUM | 33 | dmitri | inherits-at-stitch | calm | семнадцать | seventeen |
| F-NUM/irina/F-NUM_33.wav | F-NUM | 33 | irina | inherits-at-stitch | calm | семнадцать | seventeen |
| F-NUM/ruslan/F-NUM_33.wav | F-NUM | 33 | ruslan | inherits-at-stitch | calm | семнадцать | seventeen |
| F-NUM/dmitri/F-NUM_34.wav | F-NUM | 34 | dmitri | inherits-at-stitch | calm | девятьсот | nine hundred |
| F-NUM/irina/F-NUM_34.wav | F-NUM | 34 | irina | inherits-at-stitch | calm | девятьсот | nine hundred |
| F-NUM/ruslan/F-NUM_34.wav | F-NUM | 34 | ruslan | inherits-at-stitch | calm | девятьсот | nine hundred |
| F-NUM/dmitri/F-NUM_35.wav | F-NUM | 35 | dmitri | inherits-at-stitch | calm | восемнадцать | eighteen |
| F-NUM/irina/F-NUM_35.wav | F-NUM | 35 | irina | inherits-at-stitch | calm | восемнадцать | eighteen |
| F-NUM/ruslan/F-NUM_35.wav | F-NUM | 35 | ruslan | inherits-at-stitch | calm | восемнадцать | eighteen |
| F-NUM/dmitri/F-NUM_36.wav | F-NUM | 36 | dmitri | inherits-at-stitch | calm | тысяча | one thousand |
| F-NUM/irina/F-NUM_36.wav | F-NUM | 36 | irina | inherits-at-stitch | calm | тысяча | one thousand |
| F-NUM/ruslan/F-NUM_36.wav | F-NUM | 36 | ruslan | inherits-at-stitch | calm | тысяча | one thousand |
| F-NUM/dmitri/F-NUM_37.wav | F-NUM | 37 | dmitri | inherits-at-stitch | calm | девятнадцать | nineteen |
| F-NUM/irina/F-NUM_37.wav | F-NUM | 37 | irina | inherits-at-stitch | calm | девятнадцать | nineteen |
| F-NUM/ruslan/F-NUM_37.wav | F-NUM | 37 | ruslan | inherits-at-stitch | calm | девятнадцать | nineteen |
| F-PLACE/irina/F-PLACE_01.wav | F-PLACE | 1 | irina | inherits-at-stitch | calm | Вокзальной | Vokzalskaya |
| F-PLACE/dmitri/F-PLACE_01.wav | F-PLACE | 1 | dmitri | inherits-at-stitch | calm | Вокзальной | Vokzalskaya |
| F-PLACE/irina/F-PLACE_02.wav | F-PLACE | 2 | irina | inherits-at-stitch | calm | Заводской | Zavodskaya |
| F-PLACE/dmitri/F-PLACE_02.wav | F-PLACE | 2 | dmitri | inherits-at-stitch | calm | Заводской | Zavodskaya |
| F-PLACE/irina/F-PLACE_03.wav | F-PLACE | 3 | irina | inherits-at-stitch | calm | Портовой | Portovaya |
| F-PLACE/dmitri/F-PLACE_03.wav | F-PLACE | 3 | dmitri | inherits-at-stitch | calm | Портовой | Portovaya |
| F-PLACE/irina/F-PLACE_04.wav | F-PLACE | 4 | irina | inherits-at-stitch | calm | Рыночной | Rynochnaya |
| F-PLACE/dmitri/F-PLACE_04.wav | F-PLACE | 4 | dmitri | inherits-at-stitch | calm | Рыночной | Rynochnaya |
| F-PLACE/irina/F-PLACE_05.wav | F-PLACE | 5 | irina | inherits-at-stitch | calm | Каменной | Kamennaya |
| F-PLACE/dmitri/F-PLACE_05.wav | F-PLACE | 5 | dmitri | inherits-at-stitch | calm | Каменной | Kamennaya |
| F-PLACE/irina/F-PLACE_06.wav | F-PLACE | 6 | irina | inherits-at-stitch | calm | Северной | Severnaya |
| F-PLACE/dmitri/F-PLACE_06.wav | F-PLACE | 6 | dmitri | inherits-at-stitch | calm | Северной | Severnaya |
| F-PLACE/irina/F-PLACE_07.wav | F-PLACE | 7 | irina | inherits-at-stitch | calm | Университетской | Universitetskaya |
| F-PLACE/dmitri/F-PLACE_07.wav | F-PLACE | 7 | dmitri | inherits-at-stitch | calm | Университетской | Universitetskaya |
| F-PLACE/irina/F-PLACE_08.wav | F-PLACE | 8 | irina | inherits-at-stitch | calm | Больничной | Bolnichnaya |
| F-PLACE/dmitri/F-PLACE_08.wav | F-PLACE | 8 | dmitri | inherits-at-stitch | calm | Больничной | Bolnichnaya |
| F-PLACE/irina/F-PLACE_09.wav | F-PLACE | 9 | irina | inherits-at-stitch | calm | Векторной | Vektornaya |
| F-PLACE/dmitri/F-PLACE_09.wav | F-PLACE | 9 | dmitri | inherits-at-stitch | calm | Векторной | Vektornaya |
| F-PLACE/irina/F-PLACE_10.wav | F-PLACE | 10 | irina | inherits-at-stitch | calm | Южной | Yuzhnaya |
| F-PLACE/dmitri/F-PLACE_10.wav | F-PLACE | 10 | dmitri | inherits-at-stitch | calm | Южной | Yuzhnaya |
| F-PLACE/irina/F-PLACE_11.wav | F-PLACE | 11 | irina | inherits-at-stitch | calm | угол | the corner |
| F-PLACE/dmitri/F-PLACE_11.wav | F-PLACE | 11 | dmitri | inherits-at-stitch | calm | угол | the corner |
| F-PLACE/irina/F-PLACE_12.wav | F-PLACE | 12 | irina | inherits-at-stitch | calm | перекрёсток | the intersection |
| F-PLACE/dmitri/F-PLACE_12.wav | F-PLACE | 12 | dmitri | inherits-at-stitch | calm | перекрёсток | the intersection |
| F-PLACE/irina/F-PLACE_13.wav | F-PLACE | 13 | irina | inherits-at-stitch | calm | двор | the courtyard |
| F-PLACE/dmitri/F-PLACE_13.wav | F-PLACE | 13 | dmitri | inherits-at-stitch | calm | двор | the courtyard |
| F-PLACE/irina/F-PLACE_14.wav | F-PLACE | 14 | irina | inherits-at-stitch | calm | арка | the archway |
| F-PLACE/dmitri/F-PLACE_14.wav | F-PLACE | 14 | dmitri | inherits-at-stitch | calm | арка | the archway |
| F-PLACE/irina/F-PLACE_15.wav | F-PLACE | 15 | irina | inherits-at-stitch | calm | подвал | the basement |
| F-PLACE/dmitri/F-PLACE_15.wav | F-PLACE | 15 | dmitri | inherits-at-stitch | calm | подвал | the basement |
| F-PLACE/irina/F-PLACE_16.wav | F-PLACE | 16 | irina | inherits-at-stitch | calm | крыша | the roof |
| F-PLACE/dmitri/F-PLACE_16.wav | F-PLACE | 16 | dmitri | inherits-at-stitch | calm | крыша | the roof |
| F-PLACE/irina/F-PLACE_17.wav | F-PLACE | 17 | irina | inherits-at-stitch | calm | тоннель | the tunnel |
| F-PLACE/dmitri/F-PLACE_17.wav | F-PLACE | 17 | dmitri | inherits-at-stitch | calm | тоннель | the tunnel |
| F-PLACE/irina/F-PLACE_18.wav | F-PLACE | 18 | irina | inherits-at-stitch | calm | мост | the bridge |
| F-PLACE/dmitri/F-PLACE_18.wav | F-PLACE | 18 | dmitri | inherits-at-stitch | calm | мост | the bridge |
| F-PLACE/irina/F-PLACE_19.wav | F-PLACE | 19 | irina | inherits-at-stitch | calm | рынок | the market |
| F-PLACE/dmitri/F-PLACE_19.wav | F-PLACE | 19 | dmitri | inherits-at-stitch | calm | рынок | the market |
| F-PLACE/irina/F-PLACE_20.wav | F-PLACE | 20 | irina | inherits-at-stitch | calm | порт | the port |
| F-PLACE/dmitri/F-PLACE_20.wav | F-PLACE | 20 | dmitri | inherits-at-stitch | calm | порт | the port |
| F-PLACE/irina/F-PLACE_21.wav | F-PLACE | 21 | irina | inherits-at-stitch | calm | станция | the station |
| F-PLACE/dmitri/F-PLACE_21.wav | F-PLACE | 21 | dmitri | inherits-at-stitch | calm | станция | the station |
| F-PLACE/irina/F-PLACE_22.wav | F-PLACE | 22 | irina | inherits-at-stitch | calm | подземный переход | the underpass |
| F-PLACE/dmitri/F-PLACE_22.wav | F-PLACE | 22 | dmitri | inherits-at-stitch | calm | подземный переход | the underpass |
| G1/G1_01.wav | G1 | 1 | dmitri | natural | calm | Это наш угол. Ты здесь не торгуешь. | This is our corner. You don't sell here. |
| G1/G1_02.wav | G1 | 2 | dmitri | natural | calm | Первый раз — словами. Второй раз не будет. | First time is words. There won't be a second. |
| G1/G1_03.wav | G1 | 3 | dmitri | natural | calm | Уходи, пока ноги целы. | Leave while your legs still work. |
| G1/G1_04.wav | G1 | 4 | dmitri | natural | calm | Ты не местный. Здесь это важно. | You're not from here. That matters here. |
| G2/G2_01.wav | G2 | 1 | ruslan | natural | calm | Кошель и товар — сюда. Быстро. | Wallet and product — here. Fast. |
| G2/G2_02.wav | G2 | 2 | ruslan | natural | calm | Налог на глупость. Плати. | A tax on stupidity. Pay. |
| G2/G2_03.wav | G2 | 3 | ruslan | natural | calm | Красиво жить хочешь — делись. | Want to live well — share. |
| G2/G2_04.wav | G2 | 4 | ruslan | natural | calm | Ничего личного. Просто бизнес. | Nothing personal. Just business. |
| G3/G3_01.wav | G3 | 1 | dmitri | natural | calm | Кровь за кровь. Так у нас. | Blood for blood. That's how it is with us. |
| G3/G3_02.wav | G3 | 2 | dmitri | natural | calm | Ты убил нашего. Мы это не забудем. | You killed one of ours. We won't forget it. |
| G3/G3_03.wav | G3 | 3 | dmitri | natural | calm | Теперь ты — цель. Всегда. | Now you're a target. Always. |
| G4/G4_01.wav | G4 | 1 | ruslan | natural | calm | Вон они! По машинам! | There they are! To the cars! |
| G4/G4_02.wav | G4 | 2 | ruslan | natural | calm | Угол наш! Держать угол! | The corner is ours! Hold the corner! |
| G4/G4_03.wav | G4 | 3 | ruslan | natural | calm | Они идут с Рыночной! Встречаем! | They're coming from Rynochnaya! Meet them! |
| G4/G4_04.wav | G4 | 4 | ruslan | natural | calm | Не дайте им пройти к порту! | Don't let them reach the port! |
| G4/G4_05.wav | G4 | 5 | ruslan | natural | calm | Отходим! К машинам, быстро! | Fall back! To the cars, fast! |
| G5/G5_01.wav | G5 | 1 | dmitri | natural | calm | Вот он. Как по расписанию. | There he is. Right on schedule. |
| G5/G5_02.wav | G5 | 2 | dmitri | natural | calm | Дорогу ему. Закрывайте дорогу. | Block him. Close the road. |
| G5/G5_03.wav | G5 | 3 | dmitri | natural | calm | Груз его — наш. Его самого — как пойдёт. | His cargo is ours. Him — we'll see. |
| G6/G6_01.wav | G6 | 1 | ruslan | natural | calm | Он где-то здесь. Ищите. | He's around here. Search. |
| G6/G6_02.wav | G6 | 2 | ruslan | natural | calm | Кто его найдёт — тому премия. | Whoever finds him gets a bonus. |
| G6/G6_03.wav | G6 | 3 | ruslan | natural | calm | Город маленький. Спрятаться негде. | The city is small. Nowhere to hide. |
| K1/K1_01.wav | K1 | 1 | dmitri | natural | calm | Так. Ставим ограждение. Работаем. | All right. Set the barrier. We work. |
| K1/K1_02.wav | K1 | 2 | dmitri | natural | calm | Очередной подарок от города. | Another gift from the city. |
| K1/K1_03.wav | K1 | 3 | dmitri | natural | calm | К утру должно быть чисто. | It should be clean by morning. |
| K2/K2_01.wav | K2 | 1 | ruslan | natural | calm | Осторожно, там обломки. | Careful, debris over there. |
| K2/K2_02.wav | K2 | 2 | ruslan | natural | calm | Этот кусок — в машину. | That piece goes in the truck. |
| K2/K2_03.wav | K2 | 3 | ruslan | natural | calm | Стена держится. Вроде бы. | The wall is holding. Probably. |
| K3/K3_01.wav | K3 | 1 | dmitri | natural | calm | Всё. Как будто ничего не было. | Done. Like nothing happened. |
| K3/K3_02.wav | K3 | 2 | dmitri | natural | calm | Снимаем ограждение. Открываем улицу. | Take down the barrier. Open the street. |
| K4/K4_01.wav | K4 | 1 | ruslan | natural | calm | Гражданин, сюда нельзя. Идёт работа. | Citizen, you can't be here. Work in progress. |
| K4/K4_02.wav | K4 | 2 | ruslan | natural | calm | Обойдите. Там опасно. | Go around. It's dangerous there. |
| N1/N1_01.wav | N1 | 1 | irina | broadcast | calm | Сообщаем: взрыв в районе станции [STATION]. Идёт проверка. [slot→pause] | We report: an explosion near [STATION] station. An investigation is underway. |
| N1/N1_02.wav | N1 | 2 | irina | broadcast | calm | По словам очевидцев, неизвестный оставил сумку у [PLACE] и скрылся. [slot→pause] | According to witnesses, an unknown man left a bag near [PLACE] and fled. |
| N1/N1_03.wav | N1 | 3 | irina | broadcast | calm | Власти призывают сохранять спокойствие. Район станции [STATION] оцеплен. [slot→pause] | Authorities urge calm. The area around [STATION] station is cordoned off. |
| N1/N1_04.wav | N1 | 4 | irina | broadcast | calm | Движение поездов по Кольцевой временно ограничено. | Service on the Ring line is temporarily limited. |
| N2/N2_01.wav | N2 | 1 | irina | broadcast | calm | На месте взрыва работают строительные бригады. Улицу обещают открыть к утру. | Construction crews are working at the blast site. The street is expected to reopen by morning. |
| N2/N2_02.wav | N2 | 2 | irina | broadcast | calm | Район станции [STATION] снова безопасен. Ограждения сняты. [slot→pause] | The area around [STATION] station is safe again. Barriers have been removed. |
| N3/N3_01.wav | N3 | 1 | irina | broadcast | calm | Ночью у [PLACE] слышали стрельбу. Полиция комментариев не даёт. [slot→pause] | Gunfire was heard near [PLACE] tonight. Police have no comment. |
| N3/N3_02.wav | N3 | 2 | irina | broadcast | calm | Очевидцы сообщают о драке двух групп у рынка. | Witnesses report a fight between two groups near the market. |
| N3/N3_03.wav | N3 | 3 | irina | broadcast | calm | Жители жалуются: ночью снова стреляли. | Residents complain: shooting again in the night. |
| N4/N4_01.wav | N4 | 1 | irina | broadcast | calm | Кольцевая линия перевезла за ночь рекордное число пассажиров. | The Ring line carried a record number of passengers overnight. |
| N4/N4_02.wav | N4 | 2 | irina | broadcast | calm | На Заводской продолжается ночная смена. | The night shift continues at Zavodskaya. |
| N4/N4_03.wav | N4 | 3 | irina | broadcast | calm | Синоптики обещают холодную ночь. Как всегда. | Forecasters promise a cold night. As always. |
| P1/P1_01.wav | P1 | 1 | irina | loudspeaker | calm | Внимание. Выйдите с поднятыми руками. | Attention. Come out with your hands raised. |
| P1/P1_02.wav | P1 | 2 | irina | loudspeaker | calm | Вы окружены. Сопротивление бесполезно. | You are surrounded. Resistance is useless. |
| P1/P1_03.wav | P1 | 3 | irina | loudspeaker | calm | Бросьте оружие. Немедленно. | Drop the weapon. Immediately. |
| P1/P1_04.wav | P1 | 4 | irina | loudspeaker | calm | Район оцеплен. Сохраняйте спокойствие. | The district is cordoned off. Remain calm. |
| P2/P2_01.wav | P2 | 1 | dmitri | loudspeaker | calm | Стоять! Руки на виду! | Stop! Hands where I can see them! |
| P2/P2_02.wav | P2 | 2 | dmitri | loudspeaker | calm | Документы. Медленно. | Documents. Slowly. |
| P2/P2_03.wav | P2 | 3 | dmitri | loudspeaker | calm | Ни шагу назад. | Not one step back. |
| P3/P3_01.wav | P3 | 1 | irina | loudspeaker | calm | Подозреваемый ушёл. Сворачиваемся. | The suspect is gone. We're standing down. |
| P3/P3_02.wav | P3 | 2 | irina | loudspeaker | calm | Район чист. Патрули — по обычному графику. | The district is clear. Patrols resume normal schedule. |
| Q1/Q1_01.wav | Q1 | 1 | ruslan | inner-thought | calm | Деньги любят тишину. | Money loves silence. |
| Q1/Q1_02.wav | Q1 | 2 | ruslan | inner-thought | calm | Считай чужие деньги — и спи спокойно. | Count other people's money — and sleep well. |
| Q1/Q1_03.wav | Q1 | 3 | ruslan | inner-thought | calm | Хороший рейс. Слишком хороший. | Good run. Too good. |
| Q1/Q1_04.wav | Q1 | 4 | ruslan | inner-thought | calm | Все улыбаются. Значит, кто-то врёт. | Everyone's smiling. So someone's lying. |
| Q1/Q1_05.wav | Q1 | 5 | ruslan | inner-thought | calm | Сумка тяжёлая. Совесть лёгкая. | The bag is heavy. The conscience is light. |
| Q2/Q2_01.wav | Q2 | 1 | ruslan | inner-thought | calm | Город ночью — мой. | The city at night is mine. |
| Q2/Q2_02.wav | Q2 | 2 | ruslan | inner-thought | calm | Быстрее. Улица не ждёт. | Faster. The street doesn't wait. |
| Q2/Q2_03.wav | Q2 | 3 | ruslan | inner-thought | calm | Этот мотор поёт лучше радио. | This engine sings better than the radio. |
| Q2/Q2_04.wav | Q2 | 4 | ruslan | inner-thought | calm | Дорога помнит всё. | The road remembers everything. |
| Q3/Q3_01.wav | Q3 | 1 | ruslan | inner-thought | calm | Кольцевая. Город по кругу. | The Ring. The city in a circle. |
| Q3/Q3_02.wav | Q3 | 2 | ruslan | inner-thought | calm | Пусть поезд везёт. Я устал. | Let the train drive. I'm tired. |
| Q3/Q3_03.wav | Q3 | 3 | ruslan | inner-thought | calm | Отсюда город кажется мирным. Кажется. | From up here the city looks peaceful. Looks. |
| Q4/Q4_01.wav | Q4 | 1 | ruslan | inner-thought | calm | Опять этот фургон. | That van again. |
| Q4/Q4_02.wav | Q4 | 2 | ruslan | inner-thought | calm | Кто-то дышит мне в спину. | Someone is breathing down my neck. |
| Q4/Q4_03.wav | Q4 | 3 | ruslan | inner-thought | calm | Не сегодня. | Not today. |
| Q4/Q4_04.wav | Q4 | 4 | ruslan | inner-thought | calm | Я видел тебя раньше. И ты меня. | I've seen you before. And you've seen me. |
| Q5/Q5_01.wav | Q5 | 1 | ruslan | inner-thought | calm | Немного мне. Немного. | A little for me. A little. |
| Q5/Q5_02.wav | Q5 | 2 | ruslan | inner-thought | calm | Сирены. Пора тише ехать. | Sirens. Time to drive quieter. |
| Q5/Q5_03.wav | Q5 | 3 | ruslan | inner-thought | calm | Грех — это когда заметили. | Sin is when they notice. |
| R-CO-1/R-CO-1_01.wav | R-CO-1 | 1 | irina | natural | calm | Всё верно. До свидания. | All correct. Goodbye. |
| R-CO-1/R-CO-1_02.wav | R-CO-1 | 2 | irina | natural | calm | Принято. Можешь идти. | Received. You may go. |
| R-CO-2/R-CO-2_01.wav | R-CO-2 | 1 | irina | natural | calm | Я запомню этот вес. | I will remember this weight. |
| R-CO-2/R-CO-2_02.wav | R-CO-2 | 2 | irina | natural | calm | Ничего не скажу. Сегодня. | I won't say anything. Today. |
| R-CO-3/R-CO-3_01.wav | R-CO-3 | 1 | irina | natural | calm | Больше не приходи. Никогда. | Don't come again. Ever. |
| R-CO-3/R-CO-3_02.wav | R-CO-3 | 2 | irina | natural | calm | Для тебя работы нет. И не будет. | There's no work for you. And there won't be. |
| R-CO-3/R-CO-3_03.wav | R-CO-3 | 3 | irina | natural | calm | Свои всё узнают. От меня. | Our people will hear everything. From me. |
| R-HO-1/R-HO-1_01.wav | R-HO-1 | 1 | dmitri | natural | calm | Всё? Иди. | All of it? Go. |
| R-HO-1/R-HO-1_02.wav | R-HO-1 | 2 | dmitri | natural | calm | Быстро посчитал. Сходится. Вали. | Counted fast. It adds up. Get out. |
| R-HO-2/R-HO-2_01.wav | R-HO-2 | 1 | dmitri | natural | calm | Лёгкая. Слишком лёгкая. Огонь! | Light. Too light. Fire! |
| R-HO-2/R-HO-2_02.wav | R-HO-2 | 2 | dmitri | natural | calm | Ты меня за дурака держишь? Стреляй! | You take me for a fool? Shoot! |
| R-HO-2/R-HO-2_03.wav | R-HO-2 | 3 | dmitri | natural | calm | Счёт не сходится. Он не сходится! | The count's wrong. It's wrong! |
| R-HO-3/R-HO-3_01.wav | R-HO-3 | 1 | dmitri | natural | calm | Вор! У своих крадёт! Огонь! | Thief! Stealing from his own! Fire! |
| R-HO-3/R-HO-3_02.wav | R-HO-3 | 2 | dmitri | natural | calm | Ни слова. Стреляйте в него. | Not a word. Shoot him. |
| R-HO-3/R-HO-3_03.wav | R-HO-3 | 3 | dmitri | natural | calm | За эти деньги ты умрёшь здесь. | You'll die here for this money. |
| R-SH-1/R-SH-1_01.wav | R-SH-1 | 1 | dmitri | natural | calm | Ровно. До копейки. Хорошо. | Exact. To the kopeck. Good. |
| R-SH-1/R-SH-1_02.wav | R-SH-1 | 2 | dmitri | natural | calm | Считал дважды. Всё сходится. | Counted twice. It all adds up. |
| R-SH-1/R-SH-1_03.wav | R-SH-1 | 3 | dmitri | natural | calm | Чистая работа. Как всегда. | Clean work. As always. |
| R-SH-2/R-SH-2_01.wav | R-SH-2 | 1 | dmitri | natural | calm | Хм. Легче, чем должно быть. | Hm. Lighter than it should be. |
| R-SH-2/R-SH-2_02.wav | R-SH-2 | 2 | dmitri | natural | calm | Я ничего не говорю. Я просто считаю. Ещё раз. | I'm not saying anything. I'm just counting. Again. |
| R-SH-2/R-SH-2_03.wav | R-SH-2 | 3 | dmitri | natural | calm | Интересно. Очень интересно. | Interesting. Very interesting. |
| R-SH-3/R-SH-3_01.wav | R-SH-3 | 1 | dmitri | natural | calm | Не хватает. И я знаю, где оно. | It's short. And I know where it is. |
| R-SH-3/R-SH-3_02.wav | R-SH-3 | 2 | dmitri | natural | calm | Ты украл у своих. Подумай об этом. | You stole from your own. Think about that. |
| R-SH-3/R-SH-3_03.wav | R-SH-3 | 3 | dmitri | natural | calm | Это был твой последний рейс. | That was your last run. |
| R-SH-4/R-SH-4_01.wav | R-SH-4 | 1 | dmitri | natural | calm | Взять его. Живым. Пока что. | Take him. Alive. For now. |
| R-SH-4/R-SH-4_02.wav | R-SH-4 | 2 | dmitri | natural | calm | Он решил умереть за копейки. Его выбор. | He chose to die over kopecks. His choice. |
| R-SL-1/R-SL-1_01.wav | R-SL-1 | 1 | ruslan | natural | calm | Вроде всё. Хорош. | Looks like it's all there. Fine. |
| R-SL-1/R-SL-1_02.wav | R-SL-1 | 2 | ruslan | natural | calm | Деньги как деньги. Забираю. | Money's money. I'll take it. |
| R-SL-1/R-SL-1_03.wav | R-SL-1 | 3 | ruslan | natural | calm | Иди уже. У меня ужин стынет. | Go on. My dinner's getting cold. |
| R-SL-2/R-SL-2_01.wav | R-SL-2 | 1 | ruslan | natural | calm | Чё-то лёгкая сумка. Или мне кажется. | Bag feels light. Or it's just me. |
| R-SL-2/R-SL-2_02.wav | R-SL-2 | 2 | ruslan | natural | calm | А, ладно. Наверное, показалось. | Ah, forget it. Probably imagined it. |
| R-SL-3/R-SL-3_01.wav | R-SL-3 | 1 | ruslan | natural | calm | Тут половины нет, друг. Половины. | Half of it's gone, friend. Half. |
| R-SL-3/R-SL-3_02.wav | R-SL-3 | 2 | ruslan | natural | calm | Такое даже я заметил. Понимаешь? | Even I noticed that. You understand? |
| R-SL-4/R-SL-4_01.wav | R-SL-4 | 1 | ruslan | natural | calm | Э, нет. Так не пойдёт. Ребята! | Hey, no. Not like this. Boys! |
| R-SL-4/R-SL-4_02.wav | R-SL-4 | 2 | ruslan | natural | calm | Ты чё творишь? Стреляйте! | What are you doing? Shoot! |
| S1/S1_01.wav | S1 | 1 | dmitri | telecom | calm | Крыша чистая. Наблюдаю. | Roof is clean. Watching. |
| S1/S1_02.wav | S1 | 2 | dmitri | telecom | calm | Вижу движение у рынка. Проверяю. | Movement near the market. Checking. |
| S1/S1_03.wav | S1 | 3 | dmitri | telecom | calm | Сектор мой. Никого. Пока. | My sector. Nobody. For now. |
| S1/S1_04.wav | S1 | 4 | dmitri | telecom | calm | Слышу стрельбу внизу. Не моя работа. | Gunfire below. Not my job. |
| S2/S2_01.wav | S2 | 1 | ruslan | telecom | calm | Вижу цель. На стене. | Target in sight. On the wall. |
| S2/S2_02.wav | S2 | 2 | ruslan | telecom | calm | Он лезет сюда. Интересно. | He's climbing up here. Interesting. |
| S2/S2_03.wav | S2 | 3 | ruslan | telecom | calm | Ещё секунда, дружок. | One more second, friend. |
| S3/S3_01.wav | S3 | 1 | dmitri | telecom | calm | Он идёт сюда. Ухожу. | He's coming here. I'm moving. |
| S3/S3_02.wav | S3 | 2 | dmitri | telecom | calm | Позиция мертва. Ищу новую. | This position is dead. Finding a new one. |
| S3/S3_03.wav | S3 | 3 | dmitri | telecom | calm | Не сегодня. Не здесь. | Not today. Not here. |
| S4/S4_01.wav | S4 | 1 | ruslan | telecom | calm | Быстрый. Ладно. | Fast. Fine. |
| S4/S4_02.wav | S4 | 2 | ruslan | telecom | calm | В следующий раз не промахнусь. | Next time I won't miss. |
| ST1/ST1_01.wav | ST1 | 1 | ruslan | natural | calm | Ты всегда ходишь этой дорогой? | Do you always walk this way? |
| ST1/ST1_02.wav | ST1 | 2 | ruslan | natural | calm | Красивая ночь. Ты ведь тоже это видишь? | Beautiful night. You see it too, don't you? |
| ST1/ST1_03.wav | ST1 | 3 | ruslan | natural | calm | Мы ещё встретимся. | We'll meet again. |
| ST1/ST1_04.wav | ST1 | 4 | ruslan | natural | calm | Не оборачивайся. | Don't turn around. |
| T1/T1_01.wav | T1 | 1 | irina | station-pa | calm | Следующая станция — Вокзальная. | Next station — Vokzalskaya. |
| T1/T1_02.wav | T1 | 2 | irina | station-pa | calm | Следующая станция — Заводская. | Next station — Zavodskaya. |
| T1/T1_03.wav | T1 | 3 | irina | station-pa | calm | Следующая станция — Портовая. | Next station — Portovaya. |
| T1/T1_04.wav | T1 | 4 | irina | station-pa | calm | Следующая станция — Рыночная. | Next station — Rynochnaya. |
| T1/T1_05.wav | T1 | 5 | irina | station-pa | calm | Следующая станция — Каменная. | Next station — Kamennaya. |
| T1/T1_06.wav | T1 | 6 | irina | station-pa | calm | Следующая станция — Северная. | Next station — Severnaya. |
| T1/T1_07.wav | T1 | 7 | irina | station-pa | calm | Следующая станция — Университетская. | Next station — Universitetskaya. |
| T1/T1_08.wav | T1 | 8 | irina | station-pa | calm | Следующая станция — Больничная. | Next station — Bolnichnaya. |
| T1/T1_09.wav | T1 | 9 | irina | station-pa | calm | Следующая станция — Векторная. | Next station — Vektornaya. |
| T1/T1_10.wav | T1 | 10 | irina | station-pa | calm | Следующая станция — Южная. | Next station — Yuzhnaya. |
| T1b/T1b_01.wav | T1b | 1 | irina | station-pa | calm | Осторожно, двери закрываются. | Caution, the doors are closing. |
| T1b/T1b_02.wav | T1b | 2 | irina | station-pa | calm | Поезд отправляется. | The train is departing. |
| T2a/T2a_01.wav | T2a | 1 | ruslan | natural | calm | Мне до Каменной. Разбуди, если засну. | I'm going to Kamennaya. Wake me if I fall asleep. |
| T2a/T2a_02.wav | T2a | 2 | ruslan | natural | calm | Опять задержка. Как всегда ночью. | Delayed again. Like always at night. |
| T2b/T2b_01.wav | T2b | 1 | irina | natural | calm | Смотри, весь город внизу. | Look, the whole city below. |
| T2b/T2b_02.wav | T2b | 2 | irina | natural | calm | На следующей выхожу. | I get off at the next one. |
| T3/T3_01.wav | T3 | 1 | irina | station-pa | calm | Уважаемые пассажиры, сохраняйте спокойствие. | Dear passengers, please remain calm. |
| T3/T3_02.wav | T3 | 2 | irina | station-pa | calm | Курение в вагоне запрещено. | Smoking is prohibited in the car. |
| T3/T3_03.wav | T3 | 3 | irina | station-pa | calm | Кольцевая линия работает всю ночь. | The Ring line runs all night. |
| V1/V1_01.wav | V1 | 1 | dmitri | natural | calm | Вижу его. Иду следом. | I see him. I'm following. |
| V1/V1_02.wav | V1 | 2 | dmitri | natural | calm | Не спеши. Он сам к нам придёт. | Don't rush. He'll come to us. |
| V1/V1_03.wav | V1 | 3 | dmitri | natural | calm | Темп его. Держим темп. | Match his pace. Hold the pace. |
| V2/V2_01.wav | V2 | 1 | dmitri | natural | calm | Взяли! Держи его! | Got him! Hold him! |
| V2/V2_02.wav | V2 | 2 | dmitri | natural | calm | В машину! Быстро! | Into the van! Fast! |
| V2/V2_03.wav | V2 | 3 | dmitri | natural | calm | Руки! Убери его руки! | His hands! Get his hands! |
| V2/V2_04.wav | V2 | 4 | dmitri | natural | calm | Тащи! Тащи его сюда! | Drag him! Drag him here! |
| V2b/V2b_01.wav | V2b | 1 | ruslan | natural | calm | Держу! Не вырвется! | I've got him! He won't get loose! |
| V2b/V2b_02.wav | V2b | 2 | ruslan | natural | calm | Ноги! Следи за ногами! | His legs! Watch his legs! |
| V2b/V2b_03.wav | V2b | 3 | ruslan | natural | calm | Ещё чуть-чуть! Дверь! | Almost! The door! |
| V3/V3_01.wav | V3 | 1 | dmitri | natural | calm | Он дерётся! Крепче держи! | He's fighting! Hold him tighter! |
| V3/V3_02.wav | V3 | 2 | dmitri | natural | calm | Осторожно, он вооружён! | Careful, he's armed! |
| V3/V3_03.wav | V3 | 3 | dmitri | natural | calm | Не дай ему вырваться! | Don't let him break free! |
| V4/V4_01.wav | V4 | 1 | ruslan | natural | calm | Уходим! Гони! | We're leaving! Drive! |
| V4/V4_02.wav | V4 | 2 | ruslan | natural | calm | Он стреляет! Валим отсюда! | He's shooting! Get us out of here! |
| V4/V4_03.wav | V4 | 3 | ruslan | natural | calm | Бросай его! Уходим! | Drop him! Go! |
| V5/V5_01.wav | V5 | 1 | dmitri | natural | calm | Выгружай. Здесь его место. | Dump him. This is his place. |
| V5/V5_02.wav | V5 | 2 | dmitri | natural | calm | Пусть отсыпается. В тоннеле. | Let him sleep it off. In the tunnel. |
| Y1/Y1_01.wav | Y1 | 1 | ruslan | natural | calm | Заходи. Здесь свои. | Come in. You're among your own here. |
| Y1/Y1_02.wav | Y1 | 2 | ruslan | natural | calm | Отдохни. Улица подождёт. | Rest. The street can wait. |
| Y1/Y1_03.wav | Y1 | 3 | ruslan | natural | calm | Чай на плите. Как дома. | Tea's on the stove. Like home. |
| Y1/Y1_04.wav | Y1 | 4 | ruslan | natural | calm | Здесь тебя не тронут. Слово даю. | Nobody touches you here. My word. |
| Y2/Y2_01.wav | Y2 | 1 | dmitri | natural | calm | Есть работа. Товар нужно отвезти. | There's work. Product needs moving. |
| Y2/Y2_02.wav | Y2 | 2 | dmitri | natural | calm | Покупатели ждут у порта. Дорога — на тебе. | Buyers are waiting by the port. The route is on you. |
| Y2/Y2_03.wav | Y2 | 3 | dmitri | natural | calm | Один рейс. Чистый, быстрый. Справишься? | One run. Clean, fast. Can you handle it? |
| Y2/Y2_04.wav | Y2 | 4 | dmitri | natural | calm | Деньги у получателя посчитаешь сам. Понял? | You'll count the money at the receiver yourself. Understood? |
| Y2/Y2_05.wav | Y2 | 5 | dmitri | natural | calm | Сегодня тихо должно быть. Должно. | It should be quiet today. Should be. |
| Y3/Y3_01.wav | Y3 | 1 | dmitri | natural | calm | Хорошая работа. Вот твоё. | Good work. Here's yours. |
| Y3/Y3_02.wav | Y3 | 2 | dmitri | natural | calm | Получатель доволен. Это редко. | The receiver is happy. That's rare. |
| Y3/Y3_03.wav | Y3 | 3 | dmitri | natural | calm | Отдохни. Завтра, может, ещё будет. | Rest. Tomorrow there may be more. |
| Y4/Y4_01.wav | Y4 | 1 | ruslan | natural | calm | Ты уже почти свой. Почти. | You're almost one of us. Almost. |
| Y4/Y4_02.wav | Y4 | 2 | ruslan | natural | calm | За тебя поручились. Не подведи. | People vouched for you. Don't let them down. |
| Y5/Y5_01.wav | Y5 | 1 | ruslan | natural | calm | Прикрою! Иди! | I'll cover you! Go! |
| Y5/Y5_02.wav | Y5 | 2 | ruslan | natural | calm | Справа! Они справа! | On the right! They're on the right! |
| Y5/Y5_03.wav | Y5 | 3 | ruslan | natural | calm | Своих не бросаем! | We don't leave our own! |
| damage/damage_1_YELL.wav | damage | 1 | ruslan | inner-thought | yelled | АЙ! ЭТО БЫЛО ЛИШНЕЕ! | Ow. That was uncalled for. |
| damage/damage_2_YELL.wav | damage | 2 | ruslan | inner-thought | yelled | ТЫ ТОЛЬКО ЧТО ПОДПИСАЛ СЕБЕ ПРИГОВОР! | You just signed your own sentence. |
| damage/damage_3_YELL.wav | damage | 3 | ruslan | inner-thought | yelled | БОЛЬНО! МНЕ — НЕТ! УЖЕ НЕТ! | Hurt? Me — no. Not anymore. |
| kill_streak/kill_streak_1_YELL.wav | kill_streak | 1 | ruslan | inner-thought | yelled | ТРИ ПОДРЯД! ЭТО УЖЕ СТАТИСТИКА! | Three in a row. That's statistics now. |
| kill_streak/kill_streak_2_YELL.wav | kill_streak | 2 | ruslan | inner-thought | yelled | Я НЕ ЗЛЮСЬ! Я РАБОТАЮ! | I'm not angry. I'm working. |
| kill_streak/kill_streak_3_YELL.wav | kill_streak | 3 | ruslan | inner-thought | yelled | КТО-ТО ЗАКАЗЫВАЛ ТИШИНУ! ДОСТАВЛЯЮ! | Someone ordered silence? Delivering. |
| kill_streak/kill_streak_4_YELL.wav | kill_streak | 4 | ruslan | inner-thought | yelled | ПРОДОЛЖАЙТЕ! У МЕНЯ ПАТРОНОВ — КАК У ГОСУДАРСТВА ДОЛГОВ! | Keep coming. I have as much ammo as the state has debt. |
| low_health/low_health_1_YELL.wav | low_health | 1 | ruslan | inner-thought | yelled | ТАК! ДЫШИМ! МЫ ЕЩЁ НЕ ЗАКОНЧИЛИ! | Okay. Breathe. We're not done yet. |
| low_health/low_health_2_YELL.wav | low_health | 2 | ruslan | inner-thought | yelled | ЕСЛИ Я УПАДУ — ВСТАНУ ЗЛЕЕ! | If I fall, I get up angrier. |
| low_health/low_health_3_YELL.wav | low_health | 3 | ruslan | inner-thought | yelled | МЕДИЦИНА ПОДОЖДЁТ! СНАЧАЛА — ВЫ! | Medicine can wait. You first. |
| wave_start/wave_start_1_YELL.wav | wave_start | 1 | ruslan | inner-thought | yelled | ВОЛНА НОМЕР! ДА КАКАЯ РАЗНИЦА! ВСЕХ В РАСХОД! | Wave number... who cares. All of them go down. |
| wave_start/wave_start_2_YELL.wav | wave_start | 2 | ruslan | inner-thought | yelled | ОЧЕРЕДЬ, ПОЖАЛУЙСТА! ПО ОДНОМУ! ШУЧУ — ВСЕ СРАЗУ! | Form a line, please. One at a time. Kidding — all at once. |
| wave_start/wave_start_3_YELL.wav | wave_start | 3 | ruslan | inner-thought | yelled | ОПЯТЬ ОНИ! КАЛУГА, ТЫ ЩЕДРАЯ! | Them again. Kaluga, you're generous. |
| wave_start/wave_start_4_YELL.wav | wave_start | 4 | ruslan | inner-thought | yelled | МУЗЫКА ГРОМЧЕ! ГОСТИ ПРИШЛИ! | Music up. Guests have arrived. |
