import type { Food } from '../shared/types'

// Capitals, quote marks (קוטג' and קוטג׳ and קוטג), commas and double spaces don't matter, and לחמניה is also לחמנייה
function wordsOf(text: string) {
  return text.toLowerCase().replace(/['"’׳״`]/g, "").replace(/ייה/g, "יה").replace(/[-,()]/g, " ").split(/\s+/).filter((word) => word !== "")
}

// The start of a word, also after one joined letter: שמן finds בשמן, but תה doesn't find פיתה
function starts(word: string, typed: string) {
  return word.startsWith(typed) || (typed.length > 1 && /^[בהולמכש]/.test(word) && word.slice(1).startsWith(typed))
}

// The same word for one, for many, or before another word: קציצה is also קציצות and קציצת, and egg is also eggs
function formsOf(typed: string) {
  const root = typed.replace(/(ות|ים|[הת]|s)$/, "")
  if (root.length < 3) return [typed]
  if (/s$/.test(typed)) return [typed, root]
  if (/[a-z]$/.test(typed)) return [typed, `${typed}s`]
  if (/ים$/.test(typed)) return [typed, root, `${root}ה`]
  if (root !== typed) return [typed, `${root}ה`, `${root}ת`, `${root}ות`, `${root}ים`]
  return [typed, `${typed}ים`, `${typed}ות`]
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

function similar(word: string, typed: string) {
  return starts(word, typed) || (typed.length >= LONG_ENOUGH && oneMistake(word, typed))
}

// How close the name is to the typed word. Lower comes first
function rank(words: string[], forms: string[]) {
  const [typed] = forms
  // An egg without oil is the last thing to show for "oil"
  const without = words.findIndex((word) => word === "בלי" || word === "ללא")
  const name = without === -1 ? words : words.slice(0, without)
  // One of many is a bit lower, because it can be another word: פירות (fruit) is not פירה (mash)
  if (forms.includes(name[0])) return typed.endsWith("ות") && name[0].endsWith("ה") ? 0.05 : 0
  // What comes after "with" is only a part of the dish: an onion is not a liver with onion
  const joined = name.findIndex((word) => word === "עם" || word === "במילוי")
  if (forms.some((form) => (joined === -1 ? name : name.slice(0, joined)).includes(form))) return 1
  if (name.some((word) => word.startsWith(typed))) return 2
  if (name.some((word) => starts(word, typed))) return 3
  // Found through one of the other words people use for it
  return 4
}

// The list is long and this runs on every letter, so each food is split into words once
const split = new WeakMap<Food, { names: string[][]; words: string[]; calledAs: string[]; kind?: string }>()

function textOf(food: Food) {
  let text = split.get(food)
  if (text === undefined) {
    const names = [wordsOf(food.name_he), wordsOf(food.name_en)]
    const aliases = food.aliases_he.map(wordsOf)
    // What people call a basic food, like תפוחים for one apple. In the Ministry's lines single words are too general
    // (fish, salad), and only a whole phrase counts, like חלב שקדים for almond drink
    // תפוחי is also תפוחי אדמה: the other word takes the place of the first one in the name
    const rest = wordsOf(food.name_he.split(",")[0]).slice(1)
    const calledAs = food.group === "moh" ? aliases.filter((words) => words.length > 1).map((words) => words.join(" ")) : aliases.flatMap((words) => [words.join(" "), [...words, ...rest].join(" ")])
    // In English the food itself comes last: white rice is rice, and tuna in oil is not oil
    const kind = wordsOf(food.name_en.split(/,| in | with /)[0]).at(-1)
    text = { names, words: [...names.flat(), ...aliases.flat()], calledAs, kind }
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

  const forms = typed.map(formsOf)
  const found = all.filter(({ words }) => forms.every((each) => words.some((word) => starts(word, each[0]) || each.includes(word))))
  if (found.length > 0) {
    // What the user typed in moves up one place: it is probably what they came back for
    const asked = typed.join(" ")
    const place = ({ food, names, calledAs, kind }: (typeof found)[number]) => {
      // Typing exactly what a basic food is called puts it above every dish that has the word in its name
      const best = calledAs.includes(asked) || (kind !== undefined && asked === typed[0] && forms[0].includes(kind)) ? 0 : Math.min(...names.map((name) => rank(name, forms[0])))
      // People write down rice from the plate, and dry rice has almost three times the calories
      const dry = names[0].some((word) => /^(יבש|מיובש|אבק)/.test(word)) ? 0.5 : 0
      // An onion before a spring onion
      const exact = names.some((name) => name.join(" ") === asked) ? 0.1 : 0
      // For מרק עוף, chicken soup comes before vegetable soup with chicken
      const apart = typed.length === 1 || calledAs.includes(asked) || names.some((name) => name.join(" ").startsWith(asked)) ? 0 : 0.25
      return best + dry + apart - exact - (food.own_id === undefined ? 0 : 1)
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
