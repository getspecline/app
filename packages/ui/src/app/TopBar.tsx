import type { ReactNode } from "react";
import { Avatar } from "./Avatar";
import { Menu } from "./Menu";

/**
 * The bar on top of every signed-in page: the mark, the main navigation, the inbox and the person,
 * whose menu holds what they can do with their account. Links come from the app so it keeps its router.
 */
export function TopBar({ home, nav, person, menu, inbox }: { home: ReactNode; nav: ReactNode; person: { id: string; name: string }; menu: ReactNode; inbox?: ReactNode }) {
  return (
    <>
      <header className="wrap top">
        {home}
        <nav className="nav" aria-label="Main">{nav}</nav>
        <div className="top-end">
          {inbox}
          <Menu
            label={`Account menu for ${person.name}`}
            button={<><Avatar seed={person.id} /><span className="menu-name">{person.name}</span></>}
          >
            {menu}
          </Menu>
        </div>
      </header>
      <hr className="rule" />
    </>
  );
}
