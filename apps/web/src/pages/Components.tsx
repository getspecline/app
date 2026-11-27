import { PageHead, Showcase } from "@specline/ui";

/** Every element a spec can contain, with its Markdown. Not linked from the app; handed to agents and people writing specs. */
export function Components() {
  return (
    <>
      <PageHead title="Spec elements" note="Everything a spec can contain, drawn as a spec draws it. Switch to Markdown to see what to write." />
      <Showcase />
    </>
  );
}
