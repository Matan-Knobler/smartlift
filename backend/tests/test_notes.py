"""Coach notes: who may write and read them, and what a note may point to."""

import pytest

from test_programs import browser, dana, link_up, my_id, ron, yossi  # noqa: F401


def write(coach, trainee, text="Keep your back straight", **target):
    return coach.post(f"/trainees/{my_id(trainee)}/notes", json={"text": text, **target})


def test_coach_writes_a_general_note_and_the_trainee_reads_it(dana, yossi):
    link_up(yossi, dana)
    assert write(dana, yossi).status_code == 201
    [seen] = yossi.get("/notes").json()
    assert seen["text"] == "Keep your back straight"
    assert seen["workout_id"] is None and seen["exercise_id"] is None
    assert "coach_id" not in seen


def test_notes_come_newest_first_for_both_sides(dana, yossi):
    link_up(yossi, dana)
    for text in ["one", "two", "three"]:
        write(dana, yossi, text)
    assert [n["text"] for n in yossi.get("/notes").json()] == ["three", "two", "one"]
    assert [n["text"] for n in dana.get(f"/trainees/{my_id(yossi)}/notes").json()] == ["three", "two", "one"]


def test_a_note_can_point_to_an_exercise_and_to_the_trainees_workout(dana, yossi):
    link_up(yossi, dana)
    workout_id = yossi.post("/workouts").json()["id"]
    answer = write(dana, yossi, exercise_id=1, workout_id=workout_id)
    assert answer.status_code == 201
    assert (answer.json()["exercise_id"], answer.json()["workout_id"]) == (1, workout_id)


def test_a_note_cannot_point_to_an_unknown_exercise_or_to_somebody_elses_workout(client, dana, yossi):
    link_up(yossi, dana)
    assert write(dana, yossi, exercise_id=999999).status_code == 422
    other = browser(client, "other@example.com")
    other_workout = other.post("/workouts").json()["id"]
    assert write(dana, yossi, workout_id=other_workout).status_code == 422
    assert write(dana, yossi, workout_id=999999).status_code == 422


@pytest.mark.parametrize("text", ["", "   ", "x" * 501])
def test_a_note_must_have_text_of_a_sensible_length(dana, yossi, text):
    link_up(yossi, dana)
    assert write(dana, yossi, text).status_code == 422


def test_an_unlinked_coach_cannot_write_or_read_notes(dana, ron, yossi):
    link_up(yossi, dana)
    assert write(ron, yossi).status_code == 404
    assert ron.get(f"/trainees/{my_id(yossi)}/notes").status_code == 404


def test_roles_are_kept_apart(dana, yossi):
    link_up(yossi, dana)
    # A trainee cannot write, and a coach has no trainee list at /notes
    assert yossi.post(f"/trainees/{my_id(yossi)}/notes", json={"text": "hi"}).status_code in (403, 404)
    assert dana.get("/notes").status_code == 403


def test_after_disconnecting_the_notes_are_hidden_and_come_back_with_the_same_coach(dana, yossi):
    link_id = link_up(yossi, dana)
    write(dana, yossi)
    yossi.delete(f"/coach-links/{link_id}")
    assert yossi.get("/notes").json() == []
    assert dana.get(f"/trainees/{my_id(yossi)}/notes").status_code == 404
    link_up(yossi, dana)
    assert len(yossi.get("/notes").json()) == 1


def test_a_coach_does_not_see_notes_of_another_coach(dana, ron, yossi):
    link_id = link_up(yossi, dana)
    write(dana, yossi, "from Dana")
    yossi.delete(f"/coach-links/{link_id}")
    link_up(yossi, ron)
    assert yossi.get("/notes").json() == []
    assert ron.get(f"/trainees/{my_id(yossi)}/notes").json() == []


def test_a_trainee_marks_a_note_read_and_the_coach_sees_it(dana, yossi):
    link_up(yossi, dana)
    note_id = write(dana, yossi).json()["id"]
    assert yossi.get("/notes").json()[0]["read_at"] is None
    assert yossi.post(f"/notes/{note_id}/read").status_code == 204
    first = yossi.get("/notes").json()[0]["read_at"]
    assert first is not None
    # A second tap changes nothing
    assert yossi.post(f"/notes/{note_id}/read").status_code == 204
    assert dana.get(f"/trainees/{my_id(yossi)}/notes").json()[0]["read_at"] == first


def test_only_the_trainee_of_a_note_can_mark_it(client, dana, yossi):
    link_id = link_up(yossi, dana)
    note_id = write(dana, yossi).json()["id"]
    other = browser(client, "other@example.com")
    assert other.post(f"/notes/{note_id}/read").status_code == 404
    assert dana.post(f"/notes/{note_id}/read").status_code == 403
    yossi.delete(f"/coach-links/{link_id}")
    assert yossi.post(f"/notes/{note_id}/read").status_code == 404


def test_a_trainee_gets_every_unread_note_and_only_three_read_ones(dana, yossi):
    link_up(yossi, dana)
    ids = [write(dana, yossi, str(number)).json()["id"] for number in range(6)]
    for note_id in ids[:5]:
        yossi.post(f"/notes/{note_id}/read")
    assert [note["text"] for note in yossi.get("/notes").json()] == ["5", "4", "3", "2"]
    assert len(dana.get(f"/trainees/{my_id(yossi)}/notes").json()) == 6


def test_the_latest_note_of_each_exercise_stays_after_newer_ones_were_read(dana, yossi):
    link_up(yossi, dana)
    write(dana, yossi, "old squat", exercise_id=1)
    write(dana, yossi, "new squat", exercise_id=1)
    write(dana, yossi, "bench", exercise_id=2)
    for number in range(4):
        write(dana, yossi, str(number))
    for note in yossi.get("/notes").json():
        yossi.post(f"/notes/{note['id']}/read")
    assert [note["text"] for note in yossi.get("/notes/exercises").json()] == ["bench", "new squat"]
    assert dana.get("/notes/exercises").status_code == 403


def test_a_note_names_the_day_of_its_workout(dana, yossi):
    link_up(yossi, dana)
    workout = yossi.post("/workouts").json()
    write(dana, yossi, workout_id=workout["id"])
    assert yossi.get("/notes").json()[0]["workout_started_at"] == workout["started_at"]


def test_a_coach_deletes_their_own_note_only(dana, ron, yossi):
    link_id = link_up(yossi, dana)
    note_id = write(dana, yossi).json()["id"]
    path = f"/trainees/{my_id(yossi)}/notes/{note_id}"
    assert ron.delete(path).status_code == 404
    assert yossi.delete(path).status_code in (403, 404)
    assert dana.delete(path).status_code == 204
    assert dana.delete(path).status_code == 404
    assert yossi.get("/notes").json() == []
    note_id = write(dana, yossi).json()["id"]
    yossi.delete(f"/coach-links/{link_id}")
    link_up(yossi, ron)
    assert ron.delete(f"/trainees/{my_id(yossi)}/notes/{note_id}").status_code == 404


def test_the_same_note_sent_twice_is_saved_once(dana, yossi):
    link_up(yossi, dana)
    first = write(dana, yossi, client_id="note-attempt-1")
    again = write(dana, yossi, client_id="note-attempt-1")
    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json()["id"] == first.json()["id"]
    assert len(yossi.get("/notes").json()) == 1


def test_the_same_text_with_a_new_client_id_is_a_new_note(dana, yossi):
    link_up(yossi, dana)
    write(dana, yossi, client_id="note-attempt-1")
    assert write(dana, yossi, client_id="note-attempt-2").status_code == 201
    assert len(yossi.get("/notes").json()) == 2
