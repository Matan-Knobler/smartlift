import { useEffect, useState } from 'react'

type WorkoutSet = {
  id: number
  exercise: string
  weight_kg: number
  reps: number
}

function App() {
  const [sets, setSets] = useState<WorkoutSet[]>([])

  useEffect(() => {
    fetch("http://localhost:8000/sets")
      .then((response) => response.json())
      .then((data) => setSets(data))
  }, [])

  return (
    <div>
      <h1>SmartLift</h1>
      <p>My workout sets</p>
      <ul>
        {sets.map((set) => (
          <li key={set.id}>
            {set.exercise}: {set.weight_kg} kg, {set.reps} reps
          </li>
        ))}
      </ul>
    </div>
  )
}

export default App