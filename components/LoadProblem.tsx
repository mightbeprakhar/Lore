interface LoadProblemProps {
  problem: string | null;
  onRetry: () => void;
}

export function LoadProblem({ problem, onRetry }: LoadProblemProps) {
  return (
    <>
      <p role="alert">{problem}</p>
      <button type="button" onClick={onRetry}>
        Try again
      </button>
    </>
  );
}
