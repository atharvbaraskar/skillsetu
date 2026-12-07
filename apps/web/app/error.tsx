'use client';

import {Feedback} from '@skillsetu/ui/feedback';

export default function ErrorBoundary({reset}: {reset: () => void}) {
  return (
    <main id="main">
      <Feedback state="error" title="This page could not load" action={{label: 'Try again', run: reset}}>
        Check your connection and try again.
      </Feedback>
    </main>
  );
}
