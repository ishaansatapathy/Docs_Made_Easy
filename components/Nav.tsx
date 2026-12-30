import { Account } from './Account';

export function Nav() {
  return (
    <header className="nav">
      <a className="nav__brand" href="#top">Docs Made Easy</a>
      <nav aria-label="Main">
        <a href="#how">How it works</a>
        <a href="#teachers">Teaching styles</a>
        <a href="#shelf">Docs</a>
      </nav>
      <a className="btn btn--small" href="#demo">Watch a lesson</a>
      <Account />
    </header>
  );
}
