export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return <section className="panel-skeleton" aria-label="در حال دریافت اطلاعات" aria-busy="true">
    <span className="panel-skeleton__line panel-skeleton__line--wide" />
    {Array.from({ length: rows }, (_, index) => <span className="panel-skeleton__line" key={index} />)}
  </section>;
}
