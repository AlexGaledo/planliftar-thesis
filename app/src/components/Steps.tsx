/** The three dots of the new-plan journey: snap, size, ready. */
export function Steps({ done }: { done: 1 | 2 | 3 }) {
  return (
    <div className="steps" role="img" aria-label={`Step ${done} of 3`}>
      {[1, 2, 3].map((i) => (
        <i key={i} data-on={i <= done} />
      ))}
    </div>
  );
}
