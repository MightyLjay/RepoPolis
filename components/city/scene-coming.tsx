/** What stands in the place of the city while the code for the 3D view is still coming. */
export function SceneComing() {
  return (
    <div className="scene-coming">
      <div className="road-sign" role="status">
        <p>Drawing the city…</p>
        <span className="dashes" aria-hidden />
      </div>
    </div>
  );
}
