import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CollageComponent, captionOf } from './collage.component';

describe('captionOf', () => {
  it('sustituye el guion bajo por un separador legible', () => {
    expect(captionOf('POR LAS NUBES_FERNANDO COLOMO')).toBe('POR LAS NUBES · FERNANDO COLOMO');
  });

  it('deja intacto un título sin guion bajo', () => {
    expect(captionOf('EL DON')).toBe('EL DON');
  });
});

describe('CollageComponent', () => {
  let fixture: ComponentFixture<CollageComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CollageComponent] }).compileComponents();
    fixture = TestBed.createComponent(CollageComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('pinta las 35 fotos, cada una con su título visible', () => {
    const figures = Array.from(el.querySelectorAll('figure'));
    expect(figures.length).toBe(35);
    for (const figure of figures) {
      expect(figure.querySelector('figcaption')?.textContent?.trim()).toBeTruthy();
    }
  });

  it('usa las medidas reales de cada foto en vez de un 600x800 fijo', () => {
    const sizes = new Set(Array.from(el.querySelectorAll('img')).map((i) => `${i.getAttribute('width')}x${i.getAttribute('height')}`));
    expect(sizes.has('600x800')).toBeFalse();
    expect(sizes.size).toBeGreaterThan(10);
  });

  it('reparte las fotos en dos columnas desde móvil', () => {
    expect(el.querySelector('figure')?.parentElement?.classList).toContain('columns-2');
  });

  it('cada foto es un botón con nombre accesible y sin visor hasta que se toca', () => {
    const buttons = Array.from(el.querySelectorAll('figure button'));
    expect(buttons.length).toBe(35);
    expect(buttons[0].getAttribute('aria-label')).toBe(
      'Ver a pantalla completa: Pilar Blanco, actriz, en el proyecto VIOLENCIAS PERIFÉRICAS',
    );
    expect(el.querySelector('app-photo-viewer')).toBeNull();
  });

  for (const index of [0, 4]) {
    it(`tocar la foto ${index + 1} abre el visor en ella`, () => {
      el.querySelectorAll<HTMLButtonElement>('figure button')[index].click();
      fixture.detectChanges();
      expect(el.querySelector('.viewer-counter')?.textContent?.trim()).toBe(`${index + 1} / 35`);
    });
  }

  it('al cerrar quita el visor y devuelve el foco a la última foto vista', () => {
    document.body.appendChild(el);
    const click = (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };
    click('figure button');
    click('.viewer-prev');
    click('.viewer-close');
    el.querySelector('dialog')!.dispatchEvent(new AnimationEvent('animationend'));
    fixture.detectChanges();
    expect(el.querySelector('app-photo-viewer')).toBeNull();
    expect(document.activeElement).toBe(el.querySelectorAll('figure button')[34]);
    el.remove();
    document.documentElement.style.overflow = '';
  });
});
