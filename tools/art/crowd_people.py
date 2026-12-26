# The people of the crowd: who they are, how tall, and how each was asked for. None of them exists.
# Every one was painted by Higgsfield (GPT Image 2.6) from the words below, on one picture that
# shows the same person in the same clothes twenty-two times. crowd_sheet.py cuts those pictures up.
# Those who only walk past are on two pictures more, twenty-four different people on each, which
# walkers_sheet.py cuts up.
#
#   python tools/art/crowd_people.py orders.json
#
# writes the orders for all of them. The pictures themselves are not in the repository: they are
# kept in assets-src/crowd2/raw, named after the people here.
import json
import sys

# What is on each picture: four rows, the first two sitting and the last two standing, first from the
# front and then turned part way round to the person's left. The names are used by crowd_sheet.py.
SITTING = ("watch", "lean", "talk", "own", "clap_open", "clap_shut")
STANDING = ("roar", "over", "head", "tense", "clap_up")

SHEET = """A photographic reference sheet for a film's crowd library: ONE invented, ordinary adult sports spectator photographed 22 times in a studio, always the same person in the same clothes at exactly the same scale. Real photographs, candid and natural like a press picture of a crowd, not posed, not a model, not a drawing, not 3D. The face is that of an ordinary, unknown person and looks like nobody famous.

THE PERSON: {who}. Clothes: {wears}. The magenta is one flat, very bright pure magenta (#FF00FF) with natural folds and nothing printed on it. Nothing else in the picture is magenta, pink, purple or green. No logos, no letters, no numbers anywhere.

BACKGROUND: one flat, even chroma key green (#00B140) everywhere, with no floor line, no shadows on it, no grid lines, no captions. When sitting, the person sits on a low plain box in exactly the same green, so that only the person can be seen.

CAMERA: long lens, at the height of a sitting person's chest, no distortion. Soft light from high above and in front, as in a sports hall, with gentle shadows under the brows and the chin and on the lap. The eyes follow a match going on a little past the camera, never look into the lens.

LAYOUT: four horizontal rows, 6 + 6 + 5 + 5 figures, 22 in all. Every figure is complete from head to shoes, stands clear of its neighbours with green all round, and nothing is cropped at the edges. All feet in a row stand on the same line.

ROW 1, six figures SITTING, whole body facing the camera, knees close together and no wider than the shoulders as in a narrow stadium seat, left to right: (1) relaxed, watching, {idle}, mouth closed; (2) leaning far forward, elbows on the knees, hands clasped near the chin, tense; (3) head turned to the neighbour at the right of the picture, talking and smiling, one hand gesturing towards the court; (4) {own}; (5) clapping, hands apart in front of the chest, big smile; (6) the same clap with the palms together.

ROW 2, the same six sitting poses in the same order, but the whole body turned about 50 degrees so that the person faces towards the right-hand side of the picture (three-quarter view).

ROW 3, five figures STANDING, facing the camera, left to right: (1) roaring with joy, both fists thrown up high and wide, mouth wide open; (2) clapping both hands together high above the head, shouting; (3) both hands on top of the head, eyes wide, mouth open, cannot believe a miss; (4) standing tense, watching, palms pressed together in front of the chest; (5) clapping at chest height, hands apart, smiling.

ROW 4, the same five standing poses in the same order, but the whole body turned about 50 degrees so that the person faces towards the right-hand side of the picture (three-quarter view).

Rows 1 and 2 are shorter than rows 3 and 4 because the scale never changes: a sitting figure is about three quarters as tall as the standing one. Correct hands with five fingers, natural faces with real expressions."""

# `tall` is in metres, from the sole to the top of the head. `own` is what only this one does while sitting.
FANS = [
    {"name": "p01", "tall": 1.78, "who": "a man of about 35, medium build, light brown skin, short black hair, short trimmed beard", "wears": "a plain short-sleeved T-shirt in magenta, dark blue jeans, white trainers", "idle": "hands loosely clasped between the thighs", "own": "holding up a phone in both hands at eye level, filming"},
    {"name": "p02", "tall": 1.63, "who": "a woman of about 27, slim, East Asian, long straight black hair", "wears": "a loose hooded sweatshirt in magenta with the hood down, black leggings, white trainers", "idle": "forearms resting on the thighs, hands together", "own": "drinking through a straw from a large plain white paper cup held in one hand"},
    {"name": "p03", "tall": 1.76, "who": "a man of about 62, heavy build, white, short grey hair, grey moustache, glasses", "wears": "a magenta polo shirt under an open dark navy zip jacket, beige trousers, brown shoes", "idle": "arms folded over the chest", "own": "holding a plain white paper popcorn box in one hand and eating from it with the other"},
    {"name": "p04", "tall": 1.68, "who": "a woman of about 40, medium build, Black, big natural curly hair", "wears": "a magenta T-shirt under an open light blue denim jacket, black jeans, white trainers", "idle": "both hands resting on the knees", "own": "both hands cupped round the mouth, shouting encouragement"},
    {"name": "p05", "tall": 1.92, "who": "a man of about 24, tall and athletic, Black, short fade haircut", "wears": "a plain sleeveless basketball jersey in magenta over a white T-shirt, grey joggers, white high-top shoes", "idle": "leaning back a little, hands on the thighs", "own": "punching one fist forward at chest height with a shout of joy, the other hand on the thigh"},
    {"name": "p06", "tall": 1.6, "who": "a woman of about 55, South Asian, shoulder-length dark hair with grey streaks, glasses", "wears": "a magenta knitted jumper, dark grey trousers, black flat shoes", "idle": "hands folded in the lap", "own": "one hand held to the cheek, worried, mouth a little open"},
    {"name": "p07", "tall": 1.75, "who": "a man of about 45, stocky, white, bald, full ginger beard", "wears": "a magenta T-shirt, dark blue jeans, brown boots", "idle": "hands on the knees", "own": "holding up a large plain white paper cup in one hand, laughing"},
    {"name": "p08", "tall": 1.68, "who": "a woman of about 24, white, blonde hair in a high ponytail", "wears": "a magenta T-shirt, light blue jeans, white trainers", "idle": "hands clasped on one knee", "own": "holding a phone up high in one hand, filming, smiling"},
    {"name": "p09", "tall": 1.75, "who": "a man of about 30, slim, East Asian, plain black baseball cap", "wears": "a magenta T-shirt under an open black bomber jacket, black jeans, black and white trainers", "idle": "hands in the jacket pockets", "own": "looking down at a phone held in both hands over the lap"},
    {"name": "p10", "tall": 1.66, "who": "a woman of about 35, Latina, medium build, long wavy dark brown hair", "wears": "a long-sleeved magenta top, dark jeans, brown ankle boots", "idle": "arms folded", "own": "laughing out loud with one hand flat on the chest"},
    {"name": "p11", "tall": 1.74, "who": "a man of about 68, slim, Black, receding grey hair, short grey beard, glasses", "wears": "a magenta polo shirt under an open grey cardigan, dark trousers, black shoes", "idle": "chin resting on one hand, thinking, the other arm across the lap", "own": "arms folded, nodding with a small smile"},
    {"name": "p12", "tall": 1.8, "who": "a man of about 23, slim, white, tousled light brown hair", "wears": "a hooded sweatshirt in magenta with the hood down, blue jeans, white trainers", "idle": "elbows on the armrests, hands hanging loosely", "own": "eating a snack from a plain white paper tray"},
    {"name": "p13", "tall": 1.62, "who": "a woman of about 66, white, short silver hair, glasses", "wears": "a magenta T-shirt under an open cream knitted cardigan, light grey trousers, white shoes", "idle": "hands folded in the lap", "own": "one hand raised to the open mouth in surprise"},
    {"name": "p14", "tall": 1.74, "who": "a man of about 38, medium build, South Asian, thick black hair, moustache", "wears": "a plain magenta short-sleeved shirt with buttons and a collar, beige chinos, white trainers", "idle": "hands on the thighs", "own": "both arms held out, palms up, protesting at a decision"},
    {"name": "p15", "tall": 1.72, "who": "a woman of about 30, athletic, Black, long thin braids tied back", "wears": "a plain sleeveless basketball jersey in magenta over a black long-sleeved top, black leggings, white trainers", "idle": "forearms on the thighs, hands loosely together", "own": "one arm raised, pointing up, shouting with a smile"},
    {"name": "p16", "tall": 1.8, "who": "a man of about 50, big build, Latino, short black hair going grey, moustache", "wears": "a magenta T-shirt, dark grey trousers, black trainers", "idle": "arms folded over the chest", "own": "whistling with two fingers in the mouth"},
    {"name": "p17", "tall": 1.82, "who": "a man of about 28, white, long dark blond hair tied in a knot, full beard", "wears": "a magenta T-shirt under an open dark blue denim jacket, black jeans, brown boots", "idle": "one hand stroking the beard, the other on the thigh", "own": "holding a phone up in both hands above the forehead, filming over the heads in front"},
    {"name": "p18", "tall": 1.67, "who": "a woman of about 45, medium build, white, shoulder-length auburn hair", "wears": "a zipped sports top in magenta, dark blue jeans, white trainers", "idle": "hands clasped in the lap", "own": "drinking from a plain white paper cup"},
    {"name": "p19", "tall": 1.84, "who": "a man of about 33, heavy build, Black, short beard, plain black cap worn backwards", "wears": "a magenta T-shirt, black joggers, white trainers", "idle": "hands on the knees", "own": "both hands cupped round the mouth, shouting"},
    {"name": "p20", "tall": 1.58, "who": "a woman of about 28, slim, South-East Asian, black hair in a short bob with a fringe", "wears": "a magenta T-shirt, light grey joggers, white trainers", "idle": "hands between the knees", "own": "holding a large plain white paper popcorn box in the lap and eating from it"},
    {"name": "p21", "tall": 1.65, "who": "a woman of about 34, Middle Eastern, a plain dark grey headscarf round the head and neck", "wears": "a long-sleeved magenta top, wide black trousers, white trainers", "idle": "hands folded on the lap", "own": "holding up a phone in both hands at eye level, filming"},
]

# The coaches and those who work at the table. They are here for neither side and wear no magenta.
SUITS = """A photographic reference sheet for a film's crowd library: TWO invented, ordinary adults photographed 20 times in a studio, always the same two people in the same clothes at exactly the same scale. Real photographs, candid and natural like a press picture, not posed, not models, not a drawing, not 3D. The faces are those of ordinary, unknown people and look like nobody famous.

THE MAN: about 50, tall, trim, Black, very short hair, short grey beard, a charcoal suit, white shirt with an open collar, no tie, black shoes. THE WOMAN: about 42, medium height, white, dark brown hair tied back, a dark navy trouser suit, light grey top, black flat shoes. Nothing in the picture is magenta, pink, purple or green. No logos, no letters, no numbers anywhere.

BACKGROUND: one flat, even chroma key green (#00B140) everywhere, with no floor line, no shadows on it, no grid lines, no captions. When sitting, they sit on a low plain box in exactly the same green, so that only the person can be seen.

CAMERA: long lens, at the height of a sitting person's chest, no distortion. Soft light from high above and in front, as in a sports hall. The eyes follow a basketball match going on a little past the camera, never look into the lens.

LAYOUT: four horizontal rows, 4 + 4 + 6 + 6 figures, 20 in all. Every figure is complete from head to shoes, stands clear of its neighbours with green all round, and nothing is cropped at the edges. All feet in a row stand on the same line.

ROW 1, four figures SITTING, whole body facing the camera, knees close together, left to right: (1) the man, watching, forearms on the thighs, hands clasped; (2) the man, looking down, writing on a small white pad on his knee; (3) the woman, watching, hands folded in the lap; (4) the woman, looking down, writing on a small white pad on her knee.

ROW 2, the same four sitting figures in the same order, but the whole body turned about 50 degrees so that they face towards the right-hand side of the picture (three-quarter view).

ROW 3, six figures STANDING, facing the camera, left to right: (1) the man, arms folded, watching; (2) the man, pointing across the court with a straight arm, calling out; (3) the man, both hands cupped round the mouth, shouting instructions; (4) the woman, arms folded, watching; (5) the woman, pointing across the court with a straight arm, calling out; (6) the woman, both hands cupped round the mouth, shouting instructions.

ROW 4, the same six standing figures in the same order, but the whole body turned about 50 degrees so that they face towards the right-hand side of the picture (three-quarter view).

Rows 1 and 2 are shorter than rows 3 and 4 because the scale never changes. Correct hands with five fingers, natural faces with real expressions."""


WALK_STREET = """A photographic reference sheet for a film's crowd library: 24 DIFFERENT invented, ordinary ADULTS walking along a city pavement on a mild autumn afternoon, each photographed full length in a studio, all at exactly the same scale. Real photographs, candid and natural like street photography, not posed, not models, not a drawing, not 3D. Every face is that of an ordinary, unknown person and looks like nobody famous. A true mix of ages from 20 to 75, of builds, of skin tones and of men and women, as in New York.

CLOTHES: everyday autumn city clothes: jackets, hoodies, jeans, coats, trainers, boots, a suit, work clothes. Each person wears exactly ONE garment (a jacket, a hoodie, a T-shirt, a jumper, a scarf or a coat) in one flat, very bright pure magenta (#FF00FF) with natural folds and nothing printed on it. Nothing else in the picture is magenta, pink, purple or green. No logos, no letters, no numbers anywhere. Several carry something ordinary: a paper coffee cup, a backpack, a tote bag, a brown paper shopping bag, headphones over the ears, a skateboard under the arm, an orange basketball under the arm, a folded newspaper, a phone at the ear.

BACKGROUND: one flat, even chroma key green (#00B140) everywhere, with no floor line, no shadows on it, no grid lines, no captions.

CAMERA: long lens, at hip height, no distortion. Soft late afternoon light from high above and in front.

LAYOUT: four horizontal rows of 6 figures, 24 in all, evenly spaced. Every figure is complete from head to shoes, stands clear of its neighbours with green all round, and nothing is cropped at the edges. All feet in a row stand on the same line, and all rows are the same height.

ROWS 1, 2 and 3 (18 people): each seen exactly FROM THE SIDE, in profile, walking towards the RIGHT-hand side of the picture, caught at the longest moment of a natural stride: the front leg stretched forward with its heel just touching the ground, the back leg stretched behind with only its toe on the ground, the arms swinging the opposite way or carrying something, looking ahead.

ROW 4 (6 people): the first three walk straight TOWARDS the camera, one foot in front of the other; the last three walk straight AWAY from the camera and are seen from behind.

Correct hands with five fingers, natural faces, natural relaxed walking."""

WALK_BEACH = """A photographic reference sheet for a film's crowd library: 24 DIFFERENT invented, ordinary ADULTS at the seaside on a warm evening, each photographed full length in a studio, all at exactly the same scale. Real photographs, candid and natural like holiday street photography, not posed, not models, not a drawing, not 3D. Every face is that of an ordinary, unknown person and looks like nobody famous. A true mix of ages from 20 to 75, of builds, of skin tones and of men and women.

CLOTHES: modest casual summer clothes, nobody in swimwear alone: T-shirts, short-sleeved shirts, knee-length shorts, light trousers rolled up, long summer dresses, light cotton wraps, straw hats, caps, sunglasses, sandals or bare feet. Each person wears exactly ONE garment (a T-shirt, a shirt, a dress, a wrap or shorts) in one flat, very bright pure magenta (#FF00FF) with natural folds and nothing printed on it. Nothing else in the picture is magenta, pink, purple or green. No logos, no letters, no numbers anywhere. Several carry something ordinary: a rolled towel under the arm, a straw beach bag, sandals held in one hand, an ice cream cone, a small cool box, a white surfboard under the arm, a folded beach chair, a paper cup with a straw.

BACKGROUND: one flat, even chroma key green (#00B140) everywhere, with no floor line, no shadows on it, no grid lines, no captions.

CAMERA: long lens, at hip height, no distortion. Soft warm evening light from high above and in front.

LAYOUT: four horizontal rows of 6 figures, 24 in all, evenly spaced. Every figure is complete from head to feet, is clear of its neighbours with green all round, and nothing is cropped at the edges. All feet in a row stand on the same line.

ROWS 1 and 2 (12 people): each seen exactly FROM THE SIDE, in profile, strolling towards the RIGHT-hand side of the picture, caught at the longest moment of a natural stride: the front leg stretched forward with its heel just touching the ground, the back leg stretched behind with only its toe on the ground, looking ahead.

ROW 3 (6 people): the first three walk straight TOWARDS the camera, one foot in front of the other; the last three walk straight AWAY from the camera and are seen from behind.

ROW 4 (6 people): each SITTING ON THE GROUND as on a beach, seen from the front or turned part way to one side, the same scale as everybody else: (1) leaning back on both hands, legs stretched out; (2) hugging the knees, watching something; (3) cross-legged, reading a paperback book; (4) kneeling back on the heels, laughing; (5) cross-legged, drinking from a paper cup with a straw; (6) one knee up, an arm resting on it, pointing at something far off.

Correct hands with five fingers, natural faces, natural relaxed poses."""


def orders():
    """One order for each picture, as the painter takes them."""
    asked = [(one["name"], SHEET.format(**one)) for one in FANS] + [("suits", SUITS), ("walk_street", WALK_STREET), ("walk_beach", WALK_BEACH)]
    how = {"model": "gpt_image_2_6", "quality": "high", "resolution": "2k", "size": "2048x2048", "use_case": "characters"}
    return {name: {"index": i, "params": {**how, "prompt": words}} for i, (name, words) in enumerate(asked, start=1)}


if __name__ == "__main__":
    with open(sys.argv[1], "w", encoding="utf-8") as out:
        json.dump(orders(), out, indent=1)
