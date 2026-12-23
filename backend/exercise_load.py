"""Which body areas an exercise loads, worked out from its muscle, its name and its equipment.

A cautious rule of thumb and not medical knowledge. The exceptions are in data/exercise_areas.json:
an entry there replaces everything the rule says about that exercise."""

import re

# What the main muscle alone says. A machine or a cable that trains one muscle usually loads no more than this
BY_MUSCLE: dict[str, set[str]] = {
    "chest": {"shoulder"},
    "shoulders": {"shoulder"},
    "triceps": {"elbow"},
    "biceps": {"elbow"},
    "forearms": {"wrist", "elbow"},
    "lats": {"shoulder", "elbow", "upper_back"},
    "middle back": {"upper_back", "shoulder", "elbow"},
    "lower back": {"lower_back", "hip"},
    "abdominals": {"lower_back"},
    "traps": {"neck", "upper_back", "shoulder"},
    "neck": {"neck"},
    "quadriceps": {"knee"},
    "hamstrings": {"knee"},
    "glutes": {"hip"},
    "adductors": {"hip"},
    "abductors": {"hip"},
    "calves": {"ankle"},
}

LEGS = {"quadriceps", "hamstrings", "glutes", "adductors", "abductors", "calves"}
PRESS = {"shoulder", "elbow", "wrist"}
WHOLE_BODY = {"lower_back", "upper_back", "hip", "knee", "shoulder", "wrist", "elbow"}

# What the movement adds. Every line that matches the name counts
BY_NAME: list[tuple[str, set[str]]] = [
    # Legs
    (r"squat|\blunge|split squat|step[- ]?ups?\b|leg press|pistol", {"knee", "hip"}),
    # The bar rests on the front of the shoulders, with the wrists bent back under it
    (r"front (barbell )?squat\b", {"shoulder", "wrist"}),
    (r"\blunge|split squat|step[- ]?ups?\b|pistol|single-leg|one-legged|one leg\b", {"ankle"}),
    (r"deadlift|rack pull|good morning|hyperextension|back extension|superman|pull through|swing", {"lower_back", "hip"}),
    (r"deadlift|rack pull", {"upper_back"}),
    (r"deadlift", {"knee"}),
    # Lifting from the floor to the shoulders or overhead, fast
    (r"\bclean\b|snatch|\bjerk\b|rack delivery|thruster|turkish|windmill|man maker", WHOLE_BODY),
    (r"atlas|\btire\b|\bkeg\b|sandbag|farmer|yoke|log lift|circus bell|conan|car driver|battling|rickshaw", WHOLE_BODY),
    # Pressing
    (r"bench press|chest press|floor press|board press|pin press|jm press|neck press|dumbbell press|smith press|chain press"
     r"|dumbbell bench with|chest push|bag thrust|drop push|body tricep|push-?ups?\b|pushups?\b|push up|\bdips?\b|body-up|close-grip.*press|decline press|reverse triceps bench", PRESS),
    (r"shoulder press|military\)? press|kettlebell (seated |seesaw |para )?press|overhead press|push press|arnold|bradford|rocky press|cuban press|standing.*(dumbbell|barbell|bradford) press"
     r"|see-saw|anti-gravity|landmine linear|single-arm linear|handstand|press behind|seated dumbbell press|sled overhead", PRESS | {"neck"}),
    # The body holds the weight up with nothing behind the back
    (r"^(?!.*(cable|calf|curl)).*standing.*(press|raise over head)|military press$|push press|see-?saw|bradford"
     r"|^(?!.*(floor|seated)).*kettlebell.*press|landmine|linear jammer|anti-gravity", {"lower_back"}),
    # Leaning on the hands
    (r"plank|rollout|ab roller|mountain climb|bear crawl|spider crawl|inchworm|handstand|walkout|\bcrawl\b|fallout|renegade", {"shoulder", "wrist"}),
    # Pulling
    (r"bent[- ]over.*row|t-bar row with|long bar row|reverse grip bent|barbell rear delt row|sled row|two-arm.*row", {"lower_back"}),
    (r"seated.*(cable|pulley) rows?|elevated cable rows|rear delt row|low pulley row", {"lower_back"}),
    (r"\brows?\b|pull-?ups?\b|pullups?\b|chin-?ups?\b|\bchins\b|grip chin|muscle up|rope climb|pulldown", {"shoulder", "elbow", "upper_back"}),
    (r"upright.*row|row to neck", {"neck", "wrist", "shoulder"}),
    (r"shrug", {"neck", "upper_back"}),
    (r"rear delt|reverse fly|face pull|rear lateral", {"upper_back"}),
    (r"pullover|overhead|over head|behind the head|behind the neck|behind neck", {"shoulder"}),
    (r"behind the neck|behind neck", {"neck"}),
    # Arms
    (r"overhead.*tricep|triceps? overhead|standing.*triceps? extension|seated triceps press|behind the head", {"shoulder"}),
    (r"wrist|finger curl|gripper|palms-(up|down)", {"wrist"}),
    # The middle of the body
    (r"sit-?up|crunch|air bike|elbow to knee|cocoon|jackknife", {"lower_back", "neck"}),
    (r"twist|side bend|wood chop|judo flip|leg raise|landmine 180|russian", {"lower_back"}),
    (r"hanging (leg|pike)|parallel bars|gorilla", {"shoulder"}),
    # Running and jumping
    (r"jump|\bhops?\b|bound|skip|sprint|\brun|jog|treadmill|stair|skating|hurdle|depth|lateral box|rope jump|shuffle", {"ankle", "knee", "hip"}),
    (r"bicycl|\bbike|elliptical|recumbent|step mill", {"knee", "hip"}),
    (r"rowing", {"knee", "hip", "lower_back", "upper_back", "shoulder"}),
    (r"sled (push|drag)|prowler|backward drag", {"knee", "hip", "ankle"}),
    (r"medicine ball|throw|slam|chest pass|catch and", {"shoulder", "elbow", "lower_back"}),
]

# A bar across the back or in the hands makes the lower back hold it up
SPINE = re.compile(r"squat|\blunge|step[- ]?ups?\b|calf raise")
# The bar lies across the back of the shoulders and the hands reach back to hold it. In these it is held somewhere else
BAR_ON_BACK = re.compile(r"^(?!.*(front|hack|jefferson|zercher|sissy|seated calf)).*(squat|\blunge|step[- ]?ups?\b|calf raise|good morning)")
# Straight and EZ bars fix the wrists in one position
BAR_IN_HANDS = re.compile(r"curl|triceps?|skull|pullover|front raise|raise over head|front squat|overhead squat|zercher")
BARS = {"barbell", "e-z curl bar"}
# Supported by a pad, a bench or a machine, so the lower back rests
SUPPORTED = re.compile(r"leverage|(?<!smith )machine|lying|incline|bench (pull|mid)|hack squat|chest[- ]supported|smith machine (bench|incline|decline)")
# The knees stay almost straight, so the load is on the hips and the back
STRAIGHT_LEG = re.compile(r"romanian|stiff|good morning|hyperextension|back extension|pull through|rack pull|reverse hyper")
# Knees that only bend, with nothing for the hip to do
KNEE_ONLY = re.compile(r"leg extension|leg curl|hamstring curl")


def areas_by_rule(name: str, muscle: str, category: str, equipment: str | None) -> set[str]:
    lower = name.lower()
    areas = set(BY_MUSCLE.get(muscle, ()))
    # A stretch or a foam roller works on its own muscle and carries no weight
    if category == "stretching" or equipment == "foam roll":
        return areas
    if category == "plyometrics" and muscle in LEGS:
        areas |= {"ankle", "knee", "hip"}
    for pattern, loaded in BY_NAME:
        if re.search(pattern, lower):
            areas |= loaded
    if BAR_IN_HANDS.search(lower) and equipment in BARS:
        areas.add("wrist")
    if SUPPORTED.search(lower) and equipment != "barbell" and muscle != "abdominals" and not WHOLE_BODY <= areas:
        areas.discard("lower_back")
    # After the line above: a Smith machine guides the bar, but the back still carries it
    if SPINE.search(lower) and (equipment == "barbell" or "smith" in lower) and "seated" not in lower and "leg press" not in lower:
        areas.add("lower_back")
    if BAR_ON_BACK.search(lower) and (equipment == "barbell" or "smith" in lower):
        areas.add("shoulder")
    if STRAIGHT_LEG.search(lower):
        areas.discard("knee")
        areas |= {"hip", "lower_back"}
    if KNEE_ONLY.search(lower):
        areas -= {"hip", "lower_back", "ankle"}
    return areas
