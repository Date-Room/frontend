import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MicLevelMeter } from "@/components/MicLevelMeter";

// A fake Web Audio graph: the analyser hands out whatever frame the test
// sets, so we can drive the meter like a voice would.
let frameValue = 128;
const closed = vi.fn();
const disconnected = vi.fn();

class FakeAnalyser {
  fftSize = 2048;
  getByteTimeDomainData(buf: Uint8Array) {
    for (let i = 0; i < buf.length; i++) buf[i] = i % 2 ? frameValue : 256 - frameValue;
  }
}
class FakeAudioContext {
  createMediaStreamSource() {
    return { connect: () => {}, disconnect: disconnected };
  }
  createAnalyser() {
    return new FakeAnalyser();
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    closed();
    return Promise.resolve();
  }
}

let rafQueue: FrameRequestCallback[] = [];
function nextFrame() {
  const q = rafQueue;
  rafQueue = [];
  q.forEach((cb) => cb(0));
}

beforeEach(() => {
  // Cleared here, not in afterEach: the previous test's unmount runs in
  // Testing Library's own afterEach.
  closed.mockClear();
  disconnected.mockClear();
  frameValue = 128;
  rafQueue = [];
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("MediaStream", class {
    constructor(public tracks: MediaStreamTrack[]) {}
  });
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    rafQueue = [];
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const track = { readyState: "live", kind: "audio" } as unknown as MediaStreamTrack;

function level() {
  return Number(screen.getByTestId("mic-level-meter").style.getPropertyValue("--mic-level"));
}

describe("MicLevelMeter", () => {
  it("pulses with the voice without re-rendering its parent", () => {
    let parentRenders = 0;
    function Parent() {
      parentRenders++;
      return <MicLevelMeter track={track} />;
    }
    render(<Parent />);
    expect(screen.getByTestId("mic-level-meter")).toBeInTheDocument();
    expect(parentRenders).toBe(1);

    act(() => nextFrame());
    expect(level()).toBe(0);

    frameValue = 170; // talking
    act(() => nextFrame());
    const talking = level();
    expect(talking).toBeGreaterThan(0.5);

    frameValue = 128; // pause: falls back gently, not to zero at once
    act(() => nextFrame());
    expect(level()).toBeGreaterThan(0);
    expect(level()).toBeLessThan(talking);

    for (let i = 0; i < 60; i++) act(() => nextFrame());
    expect(level()).toBeLessThan(0.01);

    expect(parentRenders).toBe(1);
  });

  it("stays flat with no track, and tears the audio graph down on unmount", () => {
    const { rerender, unmount } = render(<MicLevelMeter track={null} />);
    expect(level()).toBe(0);
    expect(rafQueue).toHaveLength(0);

    rerender(<MicLevelMeter track={track} />);
    expect(rafQueue).toHaveLength(1);
    unmount();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(disconnected).toHaveBeenCalledTimes(1);
    expect(rafQueue).toHaveLength(0);
  });
});
