import type { Food } from './types'

// Capitals, quote marks (קוטג' and קוטג׳ and קוטג), commas and double spaces don't matter
function wordsOf(text: string) {
  return text.toLowerCase().replace(/['"’׳״`]/g, "").replace(/[-,()]/g, " ").split(/\s+/).filter((word) => word !== "")
}

// The start of a word, also after one joined letter: שמן finds בשמן, but תה doesn't find פיתה
function starts(word: string, typed: string) {
  return word.startsWith(typed) || (typed.length > 1 && /^[בהולמכש]/.test(word) && word.slice(1).startsWith(typed))
}

// One letter missing, extra or wrong, or two that changed places
function oneMistake(word: string, typed: string) {
  let i = 0
  while (i < word.length && word[i] === typed[i]) i++
  const rest = word.slice(i)
  const typedRest = typed.slice(i)
  return (
    rest.slice(1) === typedRest.slice(1) ||
    rest === typedRest.slice(1) ||
    rest.slice(1) === typedRest ||
    (rest[0] === typedRest[1] && rest[1] === typedRest[0] && rest.slice(2) === typedRest.slice(2))
  )
}

// In a short word one letter changes everything, so only longer ones are forgiven
const LONG_ENOUGH = 4

// One or many: נקניקיה is also נקניקיות
function withoutEnding(typed: string) {
  return typed.replace(/(ות|ים|ה)$/, "")
}

function similar(word: string, typed: string) {
  if (starts(word, typed)) return true
  if (typed.length < LONG_ENOUGH) return false
  return oneMistake(word, typed) || (withoutEnding(typed).length >= LONG_ENOUGH && word.startsWith(withoutEnding(typed)))
}

// How close the name is to the typed word. Lower comes first
function rank(words: string[], typed: string) {
  // An egg without oil is the last thing to show for "oil"
  const without = words.findIndex((word) => word === "בלי" || word === "ללא")
  const name = without === -1 ? words : words.slice(0, without)
  if (name[0] === typed) return 0
  if (name.includes(typed)) return 1
  if (name.some((word) => word.startsWith(typed))) return 2
  if (name.some((word) => starts(word, typed))) return 3
  // Found through one of the other words people use for it
  return 4
}

// The list is long and this runs on every letter, so each food is split into words once
const split = new WeakMap<Food, { names: string[][]; words: string[]; calledAs: string[] }>()

function textOf(food: Food) {
  let text = split.get(food)
  if (text === undefined) {
    const names = [wordsOf(food.name_he), wordsOf(food.name_en)]
    const aliases = food.aliases_he.map(wordsOf)
    // What people call a basic food, like תפוחים for one apple. In the Ministry's lines the other words are mostly brands
    // תפוחי is also תפוחי אדמה: the other word takes the place of the first one in the name
    const rest = wordsOf(food.name_he.split(",")[0]).slice(1)
    const calledAs = food.group === "moh" ? [] : aliases.flatMap((words) => [words.join(" "), [...words, ...rest].join(" ")])
    text = { names, words: [...names.flat(), ...aliases.flat()], calledAs }
    split.set(food, text)
  }
  return text
}

// Foods that have every typed word. When there are none, guess is true and these are the closest ones,
// so the screen can say "maybe you meant" and never pass a guess off as the answer
export function searchFoods(foods: Food[], query: string): { foods: Food[]; guess: boolean } {
  const typed = wordsOf(query)
  if (typed.length === 0) return { foods: [], guess: false }
  const all = foods.map((food) => ({ food, ...textOf(food) }))

  const found = all.filter(({ words }) => typed.every((part) => words.some((word) => starts(word, part))))
  if (found.length > 0) {
    // What the user typed in moves up one place: it is probably what they came back for
    const asked = typed.join(" ")
    const place = ({ food, names, calledAs }: (typeof found)[number]) => {
      // Typing exactly what a basic food is called puts it above every dish that has the word in its name
      const best = calledAs.includes(asked) ? 0 : Math.min(...names.map((name) => rank(name, typed[0])))
      // People write down rice from the plate, and dry rice has almost three times the calories
      const dry = names[0].some((word) => word.startsWith("יבש")) ? 0.5 : 0
      return best + dry - (food.own_id === undefined ? 0 : 1)
    }
    return { foods: found.sort((a, b) => place(a) - place(b)).map(({ food }) => food), guess: false }
  }

  // Counted in letters, so in לחם קל the bread matters more than the "light"
  const scored = all.map(({ food, words }) => ({
    food,
    score: typed.filter((part) => part.length > 1 && words.some((word) => similar(word, part))).join("").length,
  }))
  const best = Math.max(...scored.map(({ score }) => score))
  return { foods: best === 0 ? [] : scored.filter(({ score }) => score === best).map(({ food }) => food), guess: true }
}
