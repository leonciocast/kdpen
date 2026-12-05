import React from "react";

/** One calm card for the sign-in and plan screens. Booktol soft blue card. */
export default function GateNotice({ icon, title, text, children, testId }: { icon: React.ReactNode; title: string; text: React.ReactNode; children?: React.ReactNode; testId: string }) {
  return (
    <div className="container bt-page" data-testid={testId}>
      <div className="bt-gate">
        <span className="pg-icon-badge">{icon}</span>
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="d-flex gap-2 justify-content-center flex-wrap">{children}</div>
      </div>
    </div>
  );
}
