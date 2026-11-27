import type { ReactNode } from "react";
import { Avatar } from "./Avatar";
import { Menu } from "./Menu";

/**
 * The bar on top of every signed-in page: the mark, the main navigation and the person, whose
 * menu holds what they can do with their account. Links come from the app so it keeps its router.
 */
export function TopBar({ home, nav, person, menu }: { home: ReactNode; nav: ReactNode; person: { name: string; email: string }; menu: ReactNode }) {
  return (
    <>
      <header className="wrap top">
        {home}
        <nav className="nav" aria-label="Main">{nav}</nav>
        <Menu
          label={`Account menu for ${person.name}`}
          button={<><Avatar seed={person.email} /><span className="menu-name">{person.name}</span></>}
        >
          {menu}
        </Menu>
      </header>
      <hr className="rule" />
    </>
  );
}
