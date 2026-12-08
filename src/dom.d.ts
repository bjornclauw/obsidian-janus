// DOM state-preserving move; newer than the TypeScript 5 DOM typings.
interface HTMLElement {
  moveBefore(node: Node, child: Node | null): void;
}
