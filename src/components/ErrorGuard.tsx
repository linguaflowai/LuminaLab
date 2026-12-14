import { Component, type ReactNode } from 'react';

interface ErrorGuardProps {
  children: ReactNode;
  fallback: (message: string) => ReactNode;
}

interface ErrorGuardState {
  message: string | null;
}

/** Faengt Darstellungsfehler der Kinder ab und zeigt stattdessen den Ersatzinhalt. */
export class ErrorGuard extends Component<ErrorGuardProps, ErrorGuardState> {
  state: ErrorGuardState = { message: null };

  static getDerivedStateFromError(error: unknown): ErrorGuardState {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  render(): ReactNode {
    const { message } = this.state;
    return message === null ? this.props.children : this.props.fallback(message);
  }
}
