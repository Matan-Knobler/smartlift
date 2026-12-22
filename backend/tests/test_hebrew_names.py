import json

from seed import LIBRARY_PATH, load_hebrew_instructions, load_hebrew_names


def library_names() -> set[str]:
    with open(LIBRARY_PATH, encoding="utf-8") as file:
        return {entry["name"] for entry in json.load(file)}


def test_every_hebrew_name_and_instruction_belongs_to_a_library_exercise():
    names = library_names()
    assert set(load_hebrew_names()) <= names
    assert set(load_hebrew_instructions()) <= names


# The first batch of aliased exercises, the ones people search most. Later alias batches add search
# words only, so they are not held to this list
CORE_EXERCISES = (
    "Leg Press",
    "Narrow Stance Leg Press",
    "Smith Machine Leg Press",
    "Leg Extensions",
    "Single-Leg Leg Extension",
    "Seated Leg Curl",
    "Lying Leg Curls",
    "Standing Leg Curl",
    "Barbell Squat",
    "Barbell Full Squat",
    "Front Barbell Squat",
    "Goblet Squat",
    "Bodyweight Squat",
    "Dumbbell Squat",
    "Smith Machine Squat",
    "Hack Squat",
    "Barbell Hack Squat",
    "Split Squats",
    "Split Squat with Dumbbells",
    "Barbell Lunge",
    "Dumbbell Lunges",
    "Barbell Walking Lunge",
    "Bodyweight Walking Lunge",
    "Barbell Deadlift",
    "Romanian Deadlift",
    "Stiff-Legged Barbell Deadlift",
    "Stiff-Legged Dumbbell Deadlift",
    "Sumo Deadlift",
    "Trap Bar Deadlift",
    "Good Morning",
    "Barbell Hip Thrust",
    "Barbell Glute Bridge",
    "Butt Lift (Bridge)",
    "Single Leg Glute Bridge",
    "Standing Calf Raises",
    "Seated Calf Raise",
    "Calf Press",
    "Calf Press On The Leg Press Machine",
    "Thigh Abductor",
    "Thigh Adductor",
    "Barbell Bench Press - Medium Grip",
    "Wide-Grip Barbell Bench Press",
    "Close-Grip Barbell Bench Press",
    "Barbell Incline Bench Press - Medium Grip",
    "Decline Barbell Bench Press",
    "Dumbbell Bench Press",
    "Hammer Grip Incline DB Bench Press",
    "Machine Bench Press",
    "Smith Machine Bench Press",
    "Smith Machine Incline Bench Press",
    "Dumbbell Flyes",
    "Incline Dumbbell Flyes",
    "Butterfly",
    "Cable Crossover",
    "Low Cable Crossover",
    "Pushups",
    "Push-Up Wide",
    "Push-Ups - Close Triceps Position",
    "Dips - Chest Version",
    "Dips - Triceps Version",
    "Bench Dips",
    "Dip Machine",
    "Wide-Grip Lat Pulldown",
    "Close-Grip Front Lat Pulldown",
    "Full Range-Of-Motion Lat Pulldown",
    "Underhand Cable Pulldowns",
    "V-Bar Pulldown",
    "Straight-Arm Pulldown",
    "Seated Cable Rows",
    "Bent Over Barbell Row",
    "One-Arm Dumbbell Row",
    "Bent Over Two-Dumbbell Row",
    "Lying T-Bar Row",
    "T-Bar Row with Handle",
    "Pullups",
    "Chin-Up",
    "Hyperextensions (Back Extensions)",
    "Reverse Hyperextension",
    "Barbell Shrug",
    "Dumbbell Shrug",
    "Face Pull",
    "Dumbbell Shoulder Press",
    "Standing Military Press",
    "Seated Barbell Military Press",
    "Barbell Shoulder Press",
    "Machine Shoulder (Military) Press",
    "Leverage Shoulder Press",
    "Arnold Dumbbell Press",
    "Side Lateral Raise",
    "Seated Side Lateral Raise",
    "Cable Seated Lateral Raise",
    "Front Dumbbell Raise",
    "Reverse Flyes",
    "Reverse Machine Flyes",
    "Standing Dumbbell Upright Row",
    "Upright Cable Row",
    "Barbell Curl",
    "EZ-Bar Curl",
    "Dumbbell Bicep Curl",
    "Dumbbell Alternate Bicep Curl",
    "Hammer Curls",
    "Alternate Hammer Curl",
    "Cable Hammer Curls - Rope Attachment",
    "Preacher Curl",
    "Machine Preacher Curls",
    "Concentration Curls",
    "Incline Dumbbell Curl",
    "Reverse Barbell Curl",
    "Triceps Pushdown",
    "Triceps Pushdown - Rope Attachment",
    "Triceps Pushdown - V-Bar Attachment",
    "Reverse Grip Triceps Pushdown",
    "EZ-Bar Skullcrusher",
    "Cable Rope Overhead Triceps Extension",
    "Triceps Overhead Extension with Rope",
    "Machine Triceps Extension",
    "Crunches",
    "Cable Crunch",
    "Ab Roller",
    "Hanging Leg Raise",
    "Plank",
    "Side Bridge",
    "Reverse Crunch",
    "Oblique Crunches",
    "Ab Crunch Machine",
)


def test_the_most_searched_exercises_have_hebrew_steps():
    from seed import load_library

    # An exercise with no English steps has nothing to translate
    english = {exercise.name: exercise.instructions for exercise in load_library()}
    without = [
        name for name in CORE_EXERCISES if english[name] and name not in load_hebrew_instructions()
    ]
    assert without == []


def test_no_two_exercises_share_a_hebrew_name():
    """Two rows with the same Hebrew name can't be told apart in the picker."""
    import collections
    import json

    from seed import NAMES_HE_PATH  # noqa: PLC0415

    names = json.loads(NAMES_HE_PATH.read_text(encoding="utf-8"))
    counts = collections.Counter(names.values())
    assert [n for n, c in counts.items() if c > 1] == []
