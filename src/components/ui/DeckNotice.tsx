// The countdown comes from the same simulation clock as the moving aircraft.
// Rendering a new second never starts a separate timer in the HUD.
export default function DeckNotice({ notice }: { notice: string }) {
  const [phase, seconds, message] = notice.split("|");
  if (!message) return <div role="status" className="challenge-notice deck-notice">{notice}</div>;

  return (
    <div role="status" className="challenge-notice deck-notice" data-phase={phase}>
      <span className="deck-notice__light" aria-hidden="true" />
      {seconds && (
        <span className="deck-notice__time">
          {phase === "clear" ? "下次起飞" : "距起飞"}
          <strong>{seconds}</strong> 秒
        </span>
      )}
      <span>{message}</span>
    </div>
  );
}
