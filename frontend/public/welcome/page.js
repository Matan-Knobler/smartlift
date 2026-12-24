// The two things a visitor can try on the landing page, and how it scrolls. The texts come from the page itself, so this file
// is the same for Hebrew and English. Without JavaScript the page still shows the shoulder example

const data = JSON.parse(document.getElementById('page-data').textContent)

// 1. What hurts: the question and the plan change around it.
// The swaps are ones the app itself offers for these exercises, and it says the same about the ones to do with care
const plan = document.querySelector('.plan')
const question = document.querySelector('.swap h2 span')
const areaButtons = document.querySelectorAll('.areas button')

function planRow(planned, swap, turn) {
  const row = document.createElement('li')
  const now = swap ?? planned
  row.className = swap ? 'fresh' : ''
  row.style.setProperty('--turn', turn)
  row.innerHTML = `
    <span class="shot">${[0, 1].map((frame) => `<img src="/assets/photos-1/small/${now.photo}/${frame}.webp" alt="">`).join('')}</span>
    <strong>${now.name}</strong>
    ${swap ? `<small>${data.insteadOf} ${planned.name}${swap.careful ? `, ${data.careful}` : ''}</small>` : ''}
    <span class="count" dir="ltr">${planned.count}</span>`
  return row
}

function showArea(area) {
  const { headline, swaps } = data.areas[area]
  question.innerHTML = headline
  let turn = 0
  plan.replaceChildren(...data.plan.map((exercise) => planRow(exercise, swaps[exercise.photo], swaps[exercise.photo] ? turn++ : 0)))
  areaButtons.forEach((button) => button.setAttribute('aria-pressed', button.dataset.area === area))
}

areaButtons.forEach((button) => button.addEventListener('click', () => showArea(button.dataset.area)))

// 2. Logging a set: the numbers stay for the next one, the rest timer starts by itself, and a record is marked
const REST_SECONDS = 90
const set = { weight: 90, reps: 6 }
const sets = [{ weight: 60, reps: 10 }, { weight: 80, reps: 8 }, { weight: 90, reps: 6 }]
let restTimer

const show = (name, text) => { document.querySelector(`[data-show="${name}"]`).textContent = text }

function showNumbers() {
  show('weight', set.weight)
  show('reps', set.reps)
  show('volume', sets.reduce((sum, one) => sum + one.weight * one.reps, 0).toLocaleString('en'))
  show('count', sets.length)
}

function startRest() {
  clearInterval(restTimer)
  const endsAt = Date.now() + REST_SECONDS * 1000
  const tick = () => {
    const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000))
    show('rest', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)
    if (left === 0) clearInterval(restTimer)
  }
  tick()
  restTimer = setInterval(tick, 1000)
}

document.querySelectorAll('.step button').forEach((button) => button.addEventListener('click', () => {
  const { field, change } = button.dataset
  const [least, most] = field === 'weight' ? [2.5, 300] : [1, 50]
  set[field] = Math.min(most, Math.max(least, set[field] + Number(change)))
  showNumbers()
}))

document.getElementById('add-set').addEventListener('click', () => {
  const record = set.weight > Math.max(...sets.map((one) => one.weight))
  sets.push({ ...set })
  const row = document.createElement('li')
  row.className = record ? 'fresh record' : 'fresh'
  row.innerHTML = `<span>${sets.length}</span><span>${set.reps} ${data.reps}${record ? `, ${data.record}` : ''}</span><b>${set.weight} ${data.kg}</b>`
  const list = document.querySelector('.sets')
  list.append(row)
  // Only the last four, so the page below doesn't move
  while (list.children.length > 4) list.firstElementChild.remove()
  showNumbers()
  startRest()
})

// 3. Scrolling: the sets and the plates move into place the first time they are reached. What is already on the screen
// never waits, and someone who asked their device for less motion gets the page as it is
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries.filter((one) => one.isIntersecting)) {
      entry.target.classList.remove('wait')
      observer.unobserve(entry.target)
    }
  }, { threshold: 0.4 })

  document.querySelectorAll('.log, .week').forEach((part) => {
    if (part.getBoundingClientRect().top < innerHeight) return
    part.querySelectorAll('.sets li, .bar i').forEach((one) => one.style.setProperty('--order', [...one.parentElement.children].indexOf(one)))
    part.classList.add('wait')
    observer.observe(part)
  })
}

// The language link: the app reads the same saved choice, so it opens in that language too
document.querySelectorAll('[data-lang]').forEach((link) => link.addEventListener('click', () => {
  try { localStorage.setItem('language', link.dataset.lang) } catch { /* Private browsing: the choice is just not kept */ }
}))

// Wakes the sleeping free server while the visitor reads. The answer is not needed
fetch('/api/').catch(() => {})
