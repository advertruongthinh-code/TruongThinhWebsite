/** A list on its way (cms-ui-system R11): grey shapes the size of its rows, or of its tiles in the grid that `className` names. */
export const Loading = ({ rows = 3, className }: { rows?: number; className?: string }) => (
  <div className={className ? `ui-loading ui-loading--tiles ${className}` : "ui-loading"} role="img" aria-label="Đang tải">
    {Array.from({ length: rows }, (_, index) => <span key={index} />)}
  </div>
);
