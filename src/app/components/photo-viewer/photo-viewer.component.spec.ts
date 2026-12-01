import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PhotoViewerComponent, ViewerPhoto } from './photo-viewer.component';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
const PHOTOS: readonly ViewerPhoto[] = ['EL DON', 'MEDAC', 'LUMON'].map((caption) => ({
  src: `${PIXEL}#${caption}`,
  alt: `Proyecto ${caption}`,
  caption,
  width: 900,
  height: 500,
}));

describe('PhotoViewerComponent', () => {
  let fixture: ComponentFixture<PhotoViewerComponent>;
  let host: HTMLElement;
  let reducedMotion: boolean;

  const query = <T extends Element = HTMLElement>(selector: string) => host.querySelector(selector) as T;
  const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>(selector));
  const dialog = () => query<HTMLDialogElement>('dialog');
  const stage = () => query('.viewer-stage');
  const currentImg = () => query<HTMLImageElement>('.viewer-img:not(.is-leaving)');
  const currentTitle = () => query('.viewer-title:not(.is-leaving)').textContent?.trim();
  const counter = () => query('.viewer-counter').textContent?.trim();
  const click = (selector: string) => {
    query(selector).click();
    fixture.detectChanges();
  };
  const key = (k: string) => {
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true }));
    fixture.detectChanges();
  };
  const pointer = (type: string, clientX: number, isPrimary = true) => {
    stage().dispatchEvent(new PointerEvent(type, { clientX, isPrimary, bubbles: true }));
    fixture.detectChanges();
  };
  const animationEnd = (el: Element) => {
    el.dispatchEvent(new AnimationEvent('animationend', { bubbles: true }));
    fixture.detectChanges();
  };

  function create(index = 1): jasmine.Spy {
    fixture = TestBed.createComponent(PhotoViewerComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.componentRef.setInput('photos', PHOTOS);
    fixture.componentRef.setInput('start', index);
    const closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    return closed;
  }

  beforeEach(async () => {
    reducedMotion = false;
    spyOn(window, 'matchMedia').and.callFake(() => ({ matches: reducedMotion }) as MediaQueryList);
    await TestBed.configureTestingModule({ imports: [PhotoViewerComponent] }).compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
    document.documentElement.style.overflow = '';
    document.documentElement.style.scrollbarGutter = '';
  });

  it('se abre como diálogo modal con la foto pulsada, su título y el contador', async () => {
    create();
    await fixture.whenStable();
    expect(dialog().open).toBeTrue();
    expect(currentImg().getAttribute('alt')).toBe('Proyecto MEDAC');
    expect(currentTitle()).toBe('MEDAC');
    expect(counter()).toBe('2 / 3');
    expect(document.documentElement.style.overflow).toBe('hidden');
  });

  it('los botones y las flechas del teclado recorren las fotos y dan la vuelta', () => {
    create();
    click('.viewer-next');
    expect(currentTitle()).toBe('LUMON');
    key('ArrowRight');
    expect(counter()).toBe('1 / 3');
    key('ArrowLeft');
    expect(counter()).toBe('3 / 3');
    click('.viewer-prev');
    expect(currentTitle()).toBe('MEDAC');
  });

  it('anuncia la foto actual al lector de pantalla', () => {
    create();
    key('ArrowRight');
    expect(query('[aria-live="polite"]').textContent?.trim()).toBe('Foto 3 de 3: LUMON');
  });

  it('al cambiar, la foto y el título salientes conviven con los entrantes y desaparecen al acabar', () => {
    create();
    click('.viewer-next');
    expect(all('.viewer-img').length).toBe(2);
    expect(all('.viewer-title').length).toBe(2);
    expect(query('.viewer-img.is-leaving').getAttribute('alt')).toBe('');
    expect(query('.viewer-title.is-leaving').textContent?.trim()).toBe('MEDAC');
    expect(currentImg().classList).toContain('is-entering');
    expect(dialog().getAttribute('data-direction')).toBe('next');

    animationEnd(query('.viewer-img.is-leaving'));
    expect(all('.viewer-img').length).toBe(1);
    expect(all('.viewer-title').length).toBe(1);
  });

  it('la dirección de la transición sigue a la navegación', () => {
    create();
    click('.viewer-prev');
    expect(dialog().getAttribute('data-direction')).toBe('prev');
  });

  it('pasar rápido de foto no acumula fotos salientes', () => {
    create();
    click('.viewer-next');
    click('.viewer-next');
    click('.viewer-next');
    expect(all('.viewer-img').length).toBe(2);
    expect(all('.viewer-title').length).toBe(2);
  });

  it('con movimiento reducido cambia al momento, sin capa saliente', () => {
    reducedMotion = true;
    create();
    click('.viewer-next');
    expect(all('.viewer-img').length).toBe(1);
    expect(currentImg().classList).not.toContain('is-entering');
    expect(currentTitle()).toBe('LUMON');
  });

  it('deslizar cambia de foto; un toque corto o un segundo dedo no', () => {
    create();
    pointer('pointerdown', 300);
    pointer('pointerup', 200);
    expect(counter()).toBe('3 / 3');
    pointer('pointerdown', 100);
    pointer('pointerup', 220);
    expect(counter()).toBe('2 / 3');
    pointer('pointerdown', 200);
    pointer('pointerup', 215);
    expect(counter()).toBe('2 / 3');
    pointer('pointerdown', 300);
    pointer('pointerdown', 100, false);
    pointer('pointerup', 100);
    expect(counter()).toBe('2 / 3');
  });

  it('el clic que sigue a un arrastre con ratón no cierra el visor', () => {
    reducedMotion = true;
    const closed = create();
    pointer('pointerdown', 300);
    pointer('pointerup', 100);
    click('.viewer-stage');
    expect(closed).not.toHaveBeenCalled();
  });

  it('pulsar el fondo cierra, pero pulsar la foto no', () => {
    reducedMotion = true;
    const closed = create();
    currentImg().click();
    expect(closed).not.toHaveBeenCalled();
    click('.viewer-stage');
    expect(closed).toHaveBeenCalledOnceWith(1);
  });

  it('la X cierra con un fundido y emite la foto que se estaba viendo', () => {
    const closed = create();
    click('.viewer-next');
    click('.viewer-close');
    expect(dialog().classList).toContain('is-closing');
    expect(closed).not.toHaveBeenCalled();
    animationEnd(dialog());
    expect(dialog().open).toBeFalse();
    expect(closed).toHaveBeenCalledOnceWith(2);
  });

  it('el fin de la animación de un hijo no cierra antes de tiempo', () => {
    const closed = create();
    click('.viewer-close');
    animationEnd(currentImg());
    expect(closed).not.toHaveBeenCalled();
  });

  it('Esc se cancela para cerrar con la animación', () => {
    reducedMotion = true;
    const closed = create();
    const cancel = new Event('cancel', { cancelable: true });
    dialog().dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBeTrue();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('con barra de scroll clásica reserva su hueco y lo pinta del color del papel', async () => {
    spyOnProperty(window, 'innerWidth').and.returnValue(document.documentElement.clientWidth + 15);
    create();
    await fixture.whenStable();
    const { style } = document.documentElement;
    expect(style.scrollbarGutter).toBe('stable');
    expect(style.backgroundColor).toBe('oklch(var(--n))');
    fixture.destroy();
    expect(style.scrollbarGutter).toBe('');
    expect(style.backgroundColor).toBe('');
  });

  it('al destruirse devuelve el scroll de la página', async () => {
    create();
    await fixture.whenStable();
    fixture.destroy();
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.documentElement.style.scrollbarGutter).toBe('');
  });
});
