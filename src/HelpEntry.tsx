export function HelpEntry() {
  return <section className="feedback-page" aria-labelledby="help-title">
    <div className="directory-heading">
      <h1 id="help-title" tabIndex={-1}>Help &amp; feedback</h1>
      <p>What would you like to do? Choose the option that best fits.</p>
      <p>Messages and feedback are queued for review. Replies or outcomes may take time.</p>
      <p className="emergency-notice"><strong>In immediate danger, contact local emergency services.</strong> <a href="#emergency">Emergency contacts and official warnings</a></p>
    </div>
    <ul className="help-choices">
      <li className="places-panel">
        <h2><a href="#support">Ask a question or clarify an update</a></h2>
        <p>Get help using Clear Skies, ask about a report or return to an existing private support conversation for follow-ups.</p>
        <p>Keep the private conversation link safe; anyone with the link can access the chat.</p>
      </li>
      <li className="places-panel">
        <h2><a href="#feedback">Report an issue or suggest an improvement</a></h2>
        <p>Tell us about a bug, something confusing or an idea. Add screenshots if useful, after removing personal details.</p>
        <p>You receive a private reference to check the acknowledgement and outcome, rather than a chat.</p>
      </li>
      <li className="places-panel">
        <h2><a href="#providers/request">Request a provider</a></h2>
        <p>Ask us to consider a missing service or provider. Requests are reviewed before any addition.</p>
      </li>
    </ul>
    <p>For a correction to a source, use the source suggestion option on its service report. For an emergency, contact your local emergency service directly.</p>
  </section>;
}
