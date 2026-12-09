import type { ReactNode } from "react";
import { Icon } from "../lib/icons";

export function PageHeader({
  icon,
  title,
  description,
  actions,
}: {
  icon: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="app-page-header motion-enter">
      <div className="app-page-title-group">
        <span className="app-page-icon" aria-hidden="true">
          <Icon name={icon} size="lg" />
        </span>
        <div className="app-page-heading">
          <h1>{title}</h1>
          {description ? <p>{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="app-page-actions">{actions}</div> : null}
    </header>
  );
}
