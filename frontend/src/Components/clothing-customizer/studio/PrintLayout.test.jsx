import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import PrintLayout from './PrintLayout';

function makeResources() {
  const dummy = document.createElement('canvas');
  return {
    canvases: { front: dummy },
    masks: { front: dummy },
    version: 1,
  };
}

function mockCanvasContext() {
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    setLineDash: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
  });
}

test('ignores right-click pointer drag and only triggers onEnd when a drag was active', () => {
  const ctxSpy = mockCanvasContext();
  const onMove = vi.fn();
  const onEnd = vi.fn();
  render(
    <PrintLayout
      resources={makeResources()}
      panel="front"
      selected={{ side: 'front', position: { x: 0, y: 0 } }}
      onMove={onMove}
      onEnd={onEnd}
    />
  );

  const canvas = screen.getByRole('img');
  canvas.setPointerCapture = vi.fn();
  canvas.getBoundingClientRect = () => ({ width: 200, height: 200, left: 0, top: 0 });

  const makePointer = (type, init) => {
    const evt = new MouseEvent(type, { bubbles: true, ...init });
    Object.defineProperty(evt, 'pointerType', { value: init.pointerType || 'mouse' });
    Object.defineProperty(evt, 'pointerId', { value: init.pointerId || 1 });
    return evt;
  };

  // Right-click should not start drag or call onMove/onEnd
  fireEvent(canvas, makePointer('pointerdown', { pointerType: 'mouse', button: 2, pointerId: 1, clientX: 50, clientY: 50 }));
  fireEvent(canvas, makePointer('pointermove', { clientX: 80, clientY: 80 }));
  fireEvent(canvas, makePointer('pointerup', {}));
  expect(onMove).not.toHaveBeenCalled();
  expect(onEnd).not.toHaveBeenCalled();

  // Primary button drag should move and end once
  fireEvent(canvas, makePointer('pointerdown', { pointerType: 'mouse', button: 0, pointerId: 2, clientX: 50, clientY: 50 }));
  fireEvent(canvas, makePointer('pointermove', { clientX: 60, clientY: 50 }));
  fireEvent(canvas, makePointer('pointerup', {}));
  fireEvent(canvas, makePointer('pointercancel', {}));
  expect(onMove).toHaveBeenCalledTimes(1);
  expect(onEnd).toHaveBeenCalledTimes(1);

  ctxSpy.mockRestore();
});

test('only triggers arrow-key movement and onEnd on arrow key release', () => {
  const ctxSpy = mockCanvasContext();
  const onMove = vi.fn();
  const onEnd = vi.fn();
  render(
    <PrintLayout
      resources={makeResources()}
      panel="front"
      selected={{ side: 'front', position: { x: 10, y: 10 } }}
      onMove={onMove}
      onEnd={onEnd}
    />
  );

  const canvas = screen.getByRole('img');

  // Non-arrow keys should be ignored
  fireEvent.keyDown(canvas, { key: 'Tab' });
  fireEvent.keyUp(canvas, { key: 'Tab' });
  expect(onMove).not.toHaveBeenCalled();
  expect(onEnd).not.toHaveBeenCalled();

  // Shift+ArrowRight moves by 10 and calls onEnd on keyUp
  fireEvent.keyDown(canvas, { key: 'ArrowRight', shiftKey: true });
  expect(onMove).toHaveBeenCalledWith({ x: 20, y: 10 });
  fireEvent.keyUp(canvas, { key: 'ArrowRight' });
  expect(onEnd).toHaveBeenCalledTimes(1);

  ctxSpy.mockRestore();
});
