import React from "react";

/** One calm card for the sign-in and plan screens. Uses the app's existing styles only. */
export default function GateNotice({ icon, title, text, children, testId }: { icon: React.ReactNode; title: string; text: React.ReactNode; children?: React.ReactNode; testId: string }) {
  return (
    <div className="container py-5" data-testid={testId}>
      <div className="pg-card mx-auto text-center" style={{ maxWidth: "34rem" }}>
        <div className="pg-card-body p-4 p-md-5">
          <span className="pg-icon-badge mx-auto">{icon}</span>
          <h1 className="h4 fw-bold mt-3 mb-2">{title}</h1>
          <p className="text-secondary mb-4">{text}</p>
          <div className="d-flex gap-2 justify-content-center flex-wrap">{children}</div>
        </div>
      </div>
    </div>
  );
}
