import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, afterNextRender, computed, inject, input,
  output, signal, viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { prefersReducedMotion } from '../../utils/motion';

export interface ViewerPhoto {
  src: string;
  alt: string;
  /** Título del proyecto que acompaña a la foto. */
  caption: string;
  width: number;
  height: number;
}

type Direction = 'next' | 'prev';

/** Una capa pintada: la foto actual o la que está saliendo. `id` es único para que cada cambio anime de nuevo. */
interface Slide {
  id: number;
  index: number;
  state: 'idle' | 'entering' | 'leaving';
}

/** Desplazamiento mínimo en px para que un deslizamiento cambie de foto. */
const SWIPE_MIN_PX = 40;
/** Red de seguridad: si el navegador no avisa del fin del fundido de cierre, se cierra igual. */
const CLOSE_FALLBACK_MS = 400;

/**
 * Visor a pantalla completa sobre papel claro (nunca negro: la actriz no quiere nada que recuerde a una esquela).
 * Es un <dialog> modal: la página queda inerte y Esc lo cierra. Se navega con los botones, las flechas del teclado
 * o deslizando, y da la vuelta al llegar al final. Al cambiar, la foto y su título salen por un lado mientras
 * entran los nuevos (solo CSS). El contenedor lo pinta mientras está abierto y lo quita al recibir `closed`.
 */
@Component({
  selector: 'app-photo-viewer',
  templateUrl: './photo-viewer.component.html',
  styleUrl: './photo-viewer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoViewerComponent implements OnInit, OnDestroy {
  readonly photos = input.required<readonly ViewerPhoto[]>();
  /** Foto con la que se abre. */
  readonly start = input.required<number>();
  /** Se emite una vez al cerrar, con la posición de la última foto vista. */
  readonly closed = output<number>();

  readonly slides = signal<readonly Slide[]>([]);
  readonly direction = signal<Direction>('next');
  readonly closing = signal(false);

  private readonly index = computed(() => this.slides().at(-1)?.index ?? 0);
  readonly counter = computed(() => `${this.index() + 1} / ${this.photos().length}`);
  readonly announcement = computed(
    () => `Foto ${this.index() + 1} de ${this.photos().length}: ${this.photos()[this.index()]?.caption ?? ''}`,
  );

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly document = inject(DOCUMENT);
  private restoreScroll: (() => void) | null = null;
  private swipeStartX: number | null = null;
  private swiped = false;
  private closeTimeout: ReturnType<typeof setTimeout> | null = null;
  private finished = false;

  constructor() {
    afterNextRender(() => {
      this.lockScroll();
      this.dialog().nativeElement.showModal();
    });
  }

  ngOnInit(): void {
    this.slides.set([{ id: 0, index: this.start(), state: 'idle' }]);
  }

  ngOnDestroy(): void {
    this.clearCloseTimeout();
    this.restoreScroll?.();
  }

  next(): void {
    this.go('next');
  }

  previous(): void {
    this.go('prev');
  }

  /** Cierra con un fundido; con movimiento reducido, al momento. */
  close(): void {
    if (this.closing() || this.finished) {
      return;
    }
    if (this.reducedMotion()) {
      this.finish();
      return;
    }
    this.closing.set(true);
    this.closeTimeout = setTimeout(() => this.finish(), CLOSE_FALLBACK_MS);
  }

  /** Esc: el diálogo se cerraría de golpe; se cancela para cerrar con la animación. */
  onCancel(event: Event): void {
    event.preventDefault();
    this.close();
  }

  /** El navegador puede cerrar el diálogo sin pasar por `cancel` (p. ej. un segundo Esc seguido). */
  onDialogClose(): void {
    this.finish();
  }

  /** Solo cuenta el fundido del propio diálogo, no las animaciones de sus hijos. */
  onDialogAnimationEnd(event: AnimationEvent): void {
    if (this.closing() && event.target === event.currentTarget) {
      this.finish();
    }
  }

  /** La foto saliente ya no se ve: se retira junto con su título. */
  onSlideAnimationEnd(slide: Slide): void {
    if (slide.state === 'leaving') {
      this.slides.update((slides) => slides.filter((s) => s.id !== slide.id));
    }
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.next();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.previous();
    }
  }

  /** Pulsar en el papel, fuera de la foto y de los controles, cierra el visor. */
  onStageClick(event: MouseEvent): void {
    if (!this.swiped && event.target === event.currentTarget) {
      this.close();
    }
    this.swiped = false;
  }

  onPointerDown(event: PointerEvent): void {
    // Un segundo dedo (pellizco para ampliar) anula el deslizamiento.
    this.swipeStartX = event.isPrimary ? event.clientX : null;
    this.swiped = false;
  }

  onPointerCancel(): void {
    this.swipeStartX = null;
  }

  onPointerUp(event: PointerEvent): void {
    if (this.swipeStartX === null || !event.isPrimary) {
      return;
    }
    const dx = event.clientX - this.swipeStartX;
    this.swipeStartX = null;
    if (Math.abs(dx) < SWIPE_MIN_PX) {
      return;
    }
    this.swiped = true;
    this.go(dx < 0 ? 'next' : 'prev');
  }

  private go(direction: Direction): void {
    const current = this.slides().at(-1);
    if (!current || this.closing()) {
      return;
    }
    const count = this.photos().length;
    const index = (current.index + (direction === 'next' ? 1 : -1) + count) % count;
    const id = current.id + 1;
    this.direction.set(direction);
    this.slides.set(
      this.reducedMotion()
        ? [{ id, index, state: 'idle' }]
        : [{ ...current, state: 'leaving' }, { id, index, state: 'entering' }],
    );
    this.preload((index + (direction === 'next' ? 1 : -1) + count) % count);
  }

  /** Pide la foto que viene después para que la transición no entre vacía. */
  private preload(index: number): void {
    const image = this.document.createElement('img');
    image.src = this.photos()[index].src;
  }

  /**
   * El scroll se bloquea en <html> y se reserva el hueco de la barra para que la página no salte. El diálogo no
   * llega a ese hueco: se pinta con el fondo de <html>, del mismo color que el papel.
   */
  private lockScroll(): void {
    const { style } = this.document.documentElement;
    const { overflow, scrollbarGutter, backgroundColor } = style;
    const view = this.document.defaultView;
    const hasScrollbar = !!view && view.innerWidth > this.document.documentElement.clientWidth;
    style.overflow = 'hidden';
    if (hasScrollbar) {
      style.scrollbarGutter = 'stable';
      style.backgroundColor = 'oklch(var(--n))';
    }
    this.restoreScroll = () => {
      style.overflow = overflow;
      style.scrollbarGutter = scrollbarGutter;
      style.backgroundColor = backgroundColor;
    };
  }

  private reducedMotion(): boolean {
    return prefersReducedMotion(this.document.defaultView);
  }

  private clearCloseTimeout(): void {
    if (this.closeTimeout) {
      clearTimeout(this.closeTimeout);
      this.closeTimeout = null;
    }
  }

  /** Cierra el diálogo y emite `closed` una sola vez. */
  private finish(): void {
    if (this.finished) {
      return;
    }
    this.finished = true;
    this.clearCloseTimeout();
    const dialog = this.dialog().nativeElement;
    if (dialog.open) {
      dialog.close();
    }
    this.closed.emit(this.index());
  }
}
