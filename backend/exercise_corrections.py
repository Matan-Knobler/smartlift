"""What the exercise library gets wrong in its English steps, and what we show instead.

The library file stays exactly as its authors published it, so everything is corrected here when it is loaded.
The Hebrew steps are ours, so they are simply right in their own file. The sources: docs in the project, facts audit"""

import re

TYPOS = {
    "acclerate": "accelerate", "asborbing": "absorbing", "dumbell": "dumbbell", "exerise": "exercise", "foward": "forward",
    "guage": "gauge", "initate": "initiate", "kettlebll": "kettlebell", "ketttlebell": "kettlebell", "medine": "medicine",
    "parner": "partner", "pilling": "pulling", "postion": "position", "throught": "through", "througout": "throughout",
    "yourshoulder": "your shoulder", "zurcher": "Zercher",
}
TYPO_PATTERN = re.compile(r"\b(" + "|".join(TYPOS) + r")(?=s?\b)")

# Knees past the toes load the knee more and the hips and back much less (Fry 2003, Illmeier 2023, Escamilla 2023)
KNEE_FACT = (
    "The knees may go past the toes, and that is fine. It loads the knee a bit more, so if yours hurts, don't go as low."
    " Keep them pointing the same way as the feet."
)

# (what the library says, what we say)
FACTS: list[tuple[str, str]] = [
    (r"If you performed the exercise correctly, the front of the knees? should make[^.]*\. If your knees? (are|is) past[^.]*\.", KNEE_FACT),
    (r"(As in the other exercises, )?do not allow your knee to go forward beyond your toes[^.]*\."
     r"( Make sure that you keep your front shin perpendicular to the ground\.)?", KNEE_FACT),
    (r"(Also remember to not let your knees|Make sure that the knees do not) go past (your|the) toes\.", KNEE_FACT),
    # Sitting in a machine, nothing is over the toes
    (r"If the angle is less than 90-degrees then that means the knee is over the toes.*",
     "If the bottom doesn't feel good in the knee, stop going down earlier."),
    # How long a repetition takes changes little, up to about 8 seconds (Schoenfeld 2015, Amdi and King 2025)
    (r"(Tip:? )?(Ideally, lowering the weights? should take about twice as long as raising (it|them)"
     r"|it should take at least twice as long to go down than to come up)\)?\.+", "Lower it slowly and with control."),
    # Elbows above the shoulders are linked to shoulder pain (Schoenfeld 2011, Kolber 2014)
    (r"until (the dumbbells? (is|are) nearly in line with|it nearly touches|they nearly touch(es)?) your chin", "until your elbows are at shoulder height"),
    # The chest and the triceps work harder with the hands closer than that (Cogley 2005, Marcolin 2015, Kim 2016)
    (r"about 36 inches apart( from each other)?", "about shoulder width apart"),
    (r"allow the weight to hyperextend the lower back( slightly)?", "keep the lower back straight"),
    (r"Tip: At the top of the movement make sure that the little finger of your arm is higher than your thumb\.( This guarantees a good contraction\.)? ?", ""),
    # Breathing out on the hard part keeps the blood pressure lower than holding the breath (Narloch 1995)
    (r"(raise your torso back to the initial position as you )inhale", r"\1exhale"),
    (r"(Bring down the weights slowly to your side as you breathe )out", r"\1in"),
    (r"(so that your thighs are parallel to the floor while )exhaling", r"\1inhaling"),
    (r"While inhaling(, move your legs towards the torso)", r"While exhaling\1"),
    (r"(move your legs back to the starting position while )exhaling", r"\1inhaling"),
    (r"(until you feel a stretch on the hamstrings\. )Exhale", r"\1Inhale"),
    (r"(extending your hips and waist until you are back at the starting position\. )Inhale", r"\1Exhale"),
]
PATTERNS = [(re.compile(wrong, re.IGNORECASE), right) for wrong, right in FACTS]


def corrected(step: str) -> str:
    step = TYPO_PATTERN.sub(lambda found: TYPOS[found.group()], step).removesuffix(" li>")
    for wrong, right in PATTERNS:
        step = wrong.sub(right, step)
    return step.strip()
