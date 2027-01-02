// Draws the room from shapes.ts with the shaders in shaders.ts, over the still picture and
// from the same place. start.ts decides whether it runs, and asks for this file only then.
import {
  between,
  cropOf,
  dot,
  facing,
  inFront,
  minus,
  monitors,
  PLACES,
  TALLEST,
  unitOf,
  type Part,
  type Place,
  type Vector,
  type View,
} from './camera';
import { depth, everywhere, haze, photo, placing, room } from './shaders';
import { drawScreen, SCREEN } from './screens';
import { boxes, NUMBERS, unit } from './shapes';

interface Options {
  /** The still picture under the room, which shows which part of it is in view. */
  picture: HTMLImageElement;
  /** The projects on the five screens, from left to right. */
  projects: { id: string; name: string }[];
  /** Which of them is chosen now, or -1. */
  chosen: () => number;
  /** Which of them the camera should be in front of, or -1 for its place with all five. */
  goal: () => number;
  /** The camera is in front of a monitor. It can be called again while it stays there. */
  arrived: () => void;
  /** Whether the room stands still, with its last picture. */
  paused: () => boolean;
  /** How close the camera is to a monitor, from 0 in its place to 1 in front of it. */
  near: (share: number) => void;
  /** How far each monitor is from where the still picture has it, as parts of that picture.
      It's for the camera's place, also while the camera is somewhere else. */
  moved: (by: [number, number][]) => void;
  /** Takes how long a picture took, and gives the size for the next one. */
  pace: (ms: number) => number | 'slow';
  /** Stops it. */
  signal: AbortSignal;
  /** The first picture is there. */
  shown: () => void;
  /** It can't keep up. */
  slow: () => void;
}

/** The least time between two pictures, in milliseconds. More would only use the battery. */
const BETWEEN = 26;
/** The most dots that are drawn. */
const DOTS = 2e6;
/** How long the camera flies to a monitor, and back to its place, in seconds. */
const THERE = 1.5;
const BACK = 1.1;
const NEAR = 0.08;
const FAR = 70;
/** The floor's reflection and the haze are drawn smaller. Larger ones are what's slow. */
const REFLECTION = 0.4;
const HAZE = 1 / 3;
const SHADOWS = [2048, 1024] as const;
/** How bright a screen is that isn't chosen. The chosen one is at 1. lab.css does the same to
    the still picture, which has all five like this. */
const REST = 0.5;
/** A screen's brightness as light, which is what the shaders add up. */
const lightOf = (brightness: number) => brightness ** 2.2;

/** Multiplies two matrices, which are by column. */
function times(a: ArrayLike<number>, b: ArrayLike<number>) {
  const product = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 4; k++) product[column * 4 + row] += a[k * 4 + row] * b[column * 4 + k];
    }
  }
  return product;
}

/** What it looks like from a point in a direction. */
function look(eye: Vector, ahead: Vector) {
  const { right, up } = facing(ahead);
  const [r, u, a] = [right, up, ahead];
  const matrix = [r[0], u[0], a[0], 0, r[1], u[1], a[1], 0, r[2], u[2], a[2], 0, -dot(r, eye), -dot(u, eye), -dot(a, eye), 1];
  return { right, up, ahead, matrix };
}

/** Turns y over, for what the floor reflects. */
const MIRROR = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** The room as the sun sees it, for the shadows. */
const FROM_SUN = times(
  [1 / 8, 0, 0, 0, 0, 1 / 3.6, 0, 0, 0, 0, 1 / 12, 0, 0, 0, 0, 1],
  look([-0.3, 0.7, 4], [0.8165, -0.5062, 0.2776]).matrix,
);

/** The place for this window, and the part of its picture in view. It's chosen as in lab.css,
    so the links are over their monitors even while a turned phone still loads its picture. */
function viewOf(picture: HTMLImageElement) {
  const { clientWidth, clientHeight } = picture;
  const place = PLACES[matchMedia(`(max-aspect-ratio: ${TALLEST})`).matches ? 'tall' : 'wide'];
  const [x, y] = getComputedStyle(picture).objectPosition.split(' ').map((part) => parseFloat(part) / 100);
  return { place, monitors: monitors(place), crop: cropOf(place, clientWidth, clientHeight, [x, y]) };
}

/** Draws the room until `signal` stops it. */
export async function run(
  gl: WebGL2RenderingContext,
  { picture, projects, chosen, goal, arrived, paused, near: nearing, moved, pace, signal, shown, slow }: Options,
) {
  const canvas = gl.canvas as HTMLCanvasElement;
  // The light is brighter than a screen, and needs numbers with a fraction.
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
    throw new Error('No textures for bright light');
  }

  // All of them compile at the same time, and the page isn't held up where a browser can say
  // when they're ready.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const compile = (vertex: string, fragment: string) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    const places = new Map<string, WebGLUniformLocation | null>();
    const place = (name: string) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name)!;
    };
    return {
      program,
      /** Sets its numbers, by how many there are. */
      set(values: Record<string, number | ArrayLike<number>>) {
        for (const [name, value] of Object.entries(values)) {
          if (typeof value === 'number') gl.uniform1f(place(name), value);
          else if (value.length === 16) gl.uniformMatrix4fv(place(name), false, Float32Array.from(value));
          else if (value.length === 5) gl.uniform1fv(place(name), Float32Array.from(value));
          else if (value.length === 4) gl.uniform4fv(place(name), Float32Array.from(value));
          else if (value.length === 3) gl.uniform3fv(place(name), Float32Array.from(value));
          else gl.uniform2fv(place(name), Float32Array.from(value));
        }
      },
      texture(name: string, number: number, texture: WebGLTexture | null, type: number = gl.TEXTURE_2D) {
        gl.activeTexture(gl.TEXTURE0 + number);
        gl.bindTexture(type, texture);
        gl.uniform1i(place(name), number);
      },
    };
  };
  const programs = {
    room: compile(placing, room),
    depth: compile(placing, depth),
    haze: compile(everywhere, haze),
    photo: compile(everywhere, photo),
  };
  const all = Object.values(programs);
  if (parallel) {
    while (!all.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) {
      await new Promise((done) => setTimeout(done, 15));
      if (signal.aborted) return;
    }
  }
  for (const { program } of all) {
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) continue;
    const shaders = gl.getAttachedShaders(program) ?? [];
    throw new Error(`A shader failed. ${shaders.map((shader) => gl.getShaderInfoLog(shader)).join(' ')}`);
  }

  // The boxes.
  const buffer = (type: number, data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => {
    const made = gl.createBuffer();
    gl.bindBuffer(type, made);
    gl.bufferData(type, data, gl.STATIC_DRAW);
    return made;
  };
  const shared = [unit.corners, unit.normals].map((data) => buffer(gl.ARRAY_BUFFER, data));
  const triangles = buffer(gl.ELEMENT_ARRAY_BUFFER, unit.triangles);
  const group = (data: Float32Array<ArrayBuffer>, rounded: boolean) => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    for (const [i, made] of shared.entries()) {
      gl.bindBuffer(gl.ARRAY_BUFFER, made);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
    }
    buffer(gl.ARRAY_BUFFER, data);
    for (let i = 0; i < NUMBERS / 4; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, NUMBERS * 4, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    return { array, rounded, boxes: data.length / NUMBERS, triangles: rounded ? unit.triangles.length : unit.flat };
  };
  const near = group(boxes.near, true);
  const far = group(boxes.far, false);
  const shell = group(boxes.shell, false);
  const nothing = gl.createVertexArray();
  const draw = ({ set }: (typeof programs)['room'], groups: (typeof near)[]) => {
    for (const { array, rounded, boxes, triangles } of groups) {
      gl.bindVertexArray(array);
      set({ rounded: rounded ? 1 : 0 });
      gl.drawElementsInstanced(gl.TRIANGLES, triangles, gl.UNSIGNED_SHORT, 0, boxes);
    }
  };

  // What it's drawn into.
  const texture = (format: number, width: number, height: number, smooth = false) => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(gl.TEXTURE_2D, smooth ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
  };
  const framebuffer = (attach: () => void) => {
    const made = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, made);
    attach();
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Nothing to draw into');
    return made;
  };
  const into = (attachment: number, texture: WebGLTexture) =>
    gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, texture, 0);

  // The sun doesn't move and nothing that turns is in its way, so its shadows are drawn once.
  const shadows = texture(gl.DEPTH_COMPONENT24, ...SHADOWS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  framebuffer(() => {
    into(gl.DEPTH_ATTACHMENT, shadows);
    gl.drawBuffers([gl.NONE]);
  });
  gl.viewport(0, 0, ...SHADOWS);
  gl.enable(gl.DEPTH_TEST);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.useProgram(programs.depth.program);
  programs.depth.set({ camera: FROM_SUN, time: 0 });
  draw(programs.depth, [near, far]);

  const screens = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, screens);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, ...SCREEN, projects.length);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const [at, project] of projects.entries()) {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, at, ...SCREEN, 1, gl.RGBA, gl.UNSIGNED_BYTE, drawScreen(project));
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

  /** Makes what the room is drawn into, at the size it has now. */
  function makeSizes(scale: number) {
    const { clientWidth, clientHeight } = canvas;
    const dots = Math.min(devicePixelRatio, 1.5);
    canvas.width = clientWidth * dots;
    canvas.height = clientHeight * dots;
    const share = Math.min(dots, Math.sqrt(DOTS / (clientWidth * clientHeight))) * scale;
    const at = (part: number): [number, number] => [
      Math.max(8, Math.floor(clientWidth * share * part)),
      Math.max(8, Math.floor(clientHeight * share * part)),
    ];
    const [full, small, soft] = [at(1), at(REFLECTION), at(HAZE)];

    const samples = Math.min(4, Math.max(...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)));
    const buffers: WebGLRenderbuffer[] = [];
    const renderbuffer = (attachment: number, format: number) => {
      const made = gl.createRenderbuffer();
      buffers.push(made);
      gl.bindRenderbuffer(gl.RENDERBUFFER, made);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, ...full);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, made);
    };
    const textures = {
      picture: texture(gl.RGBA16F, ...full, true),
      reflection: texture(gl.RGBA16F, ...small, true),
      behind: texture(gl.DEPTH_COMPONENT24, ...small),
      haze: texture(gl.RGBA16F, ...soft, true),
    };
    gl.bindTexture(gl.TEXTURE_2D, textures.haze);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    // The depth stays in its own buffer. Copying it to read it again took most of the time.
    const framebuffers = {
      smooth: framebuffer(() => {
        renderbuffer(gl.COLOR_ATTACHMENT0, gl.RGBA16F);
        renderbuffer(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
      }),
      picture: framebuffer(() => into(gl.COLOR_ATTACHMENT0, textures.picture)),
      reflection: framebuffer(() => {
        into(gl.COLOR_ATTACHMENT0, textures.reflection);
        into(gl.DEPTH_ATTACHMENT, textures.behind);
      }),
      haze: framebuffer(() => into(gl.COLOR_ATTACHMENT0, textures.haze)),
    };
    const free = () => {
      for (const made of Object.values(textures)) gl.deleteTexture(made);
      for (const made of Object.values(framebuffers)) gl.deleteFramebuffer(made);
      for (const made of buffers) gl.deleteRenderbuffer(made);
    };
    return { full, small, soft, textures, framebuffers, free, scale, ...viewOf(picture) };
  }
  let sizes: ReturnType<typeof makeSizes> | undefined;
  /** Whether the canvas has another size than before. */
  let resized = true;
  let scale = 1;

  let time = 0;
  /** Where the mouse is, from -1 to 1, and how far the camera has followed it. */
  const mouse = [0, 0];
  const followed = [0, 0];
  /** How bright each screen is now. */
  const brightness = projects.map(() => REST);

  /** Says how far the monitors have moved in the picture, now that the camera has. */
  function follow(place: Place, before: Part[], from: Vector) {
    const now = monitors({ ...place, from });
    moved(before.map((was, i) => [
      now[i].x + now[i].width / 2 - was.x - was.width / 2,
      now[i].y + now[i].height / 2 - was.y - was.height / 2,
    ]));
  }

  /** The view from the camera's place, where it's never quite still. */
  function atRest({ place, crop, monitors: before }: ReturnType<typeof makeSizes>): View {
    const { shape, from: [x, y, z], to, zoom } = place;
    const from: Vector = [
      x + followed[0] * 0.2 + Math.sin(time * 0.31) * 0.048,
      y + followed[1] * 0.12 + Math.sin(time * 0.43) * 0.032,
      z,
    ];
    follow(place, before, from);
    return { from, ahead: unitOf(minus(to, from)), zoom, shape, crop };
  }

  /** The flight that the camera is on, or the last one. It starts at a monitor, at its place,
      which is -1, or at a view in the middle of another flight. `done` goes from 0 to 1. */
  let flight: { start: number | View; end: number; done: number } = { start: -1, end: -1, done: 1 };
  let view: View | undefined;

  /** Moves the camera on, and gives what it sees. */
  function fly(sizes: ReturnType<typeof makeSizes>, seconds: number, turned: boolean) {
    const end = goal();
    if (end !== flight.end) flight = { start: flight.done < 1 && view ? view : flight.end, end, done: 0 };
    // A view from before the window changed has another shape than the room has now.
    else if (turned && typeof flight.start !== 'number') flight.done = 1;
    else flight.done = Math.min(1, flight.done + seconds / (end < 0 ? BACK : THERE));
    const rest = atRest(sizes);
    if (flight.done === 1 && end < 0) view = rest;
    else {
      const room = canvas.getBoundingClientRect();
      const viewAt = (monitor: number) =>
        monitor < 0 ? rest : inFront(monitor, sizes.place, room, innerWidth, innerHeight);
      const start = typeof flight.start === 'number' ? viewAt(flight.start) : flight.start;
      view = between(start, viewAt(end), flight.done);
    }
    nearing(1 - view.from[2] / rest.from[2]);
    return view;
  }

  function drawRoom(
    { full, small, soft, textures, framebuffers }: ReturnType<typeof makeSizes>,
    { from: eye, ahead: way, zoom, shape, crop }: View,
  ) {
    const { right, up, ahead, matrix } = look(eye, way);
    // Only the part in view is drawn, so it's the same as in the still picture.
    const { x, width, height } = crop;
    // The shaders measure it from the bottom.
    const y = 1 - crop.y - height;
    const part = [x, y, width, height];
    const lens = [
      zoom / shape / width, 0, 0, 0,
      0, zoom / height, 0, 0,
      (1 - 2 * x) / width - 1, (1 - 2 * y) / height - 1, (FAR + NEAR) / (FAR - NEAR), 1,
      0, 0, (-2 * FAR * NEAR) / (FAR - NEAR), 0,
    ];
    const camera = times(lens, matrix);

    const { room, haze, photo } = programs;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0.62, 0.42, 0.265, 1);
    gl.useProgram(room.program);
    room.texture('shadows', 0, shadows);
    room.texture('screens', 1, screens, gl.TEXTURE_2D_ARRAY);
    room.set({ time, eye, fromSun: FROM_SUN, chair: [0, 0], power: brightness.map(lightOf) });

    // What the floor reflects. It can't be read while it's drawn.
    room.texture('reflection', 2, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers.reflection);
    gl.viewport(0, 0, ...small);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.frontFace(gl.CCW);
    room.set({ camera: times(camera, MIRROR), size: small, mirrored: 1 });
    draw(room, [near, shell]);
    room.texture('reflection', 2, textures.reflection);
    gl.generateMipmap(gl.TEXTURE_2D);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers.smooth);
    gl.viewport(0, 0, ...full);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.frontFace(gl.CW);
    room.set({ camera, size: full, mirrored: 0 });
    draw(room, [near, far, shell]);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffers.smooth);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffers.picture);
    gl.blitFramebuffer(0, 0, ...full, 0, 0, ...full, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(nothing);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers.haze);
    gl.viewport(0, 0, ...soft);
    gl.useProgram(haze.program);
    haze.texture('picture', 0, textures.picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    haze.set({ size: soft, time, crop: part, eye, right, up, ahead, lens: [shape / zoom, 1 / zoom] });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(photo.program);
    photo.texture('picture', 0, textures.picture);
    photo.texture('light', 1, textures.haze);
    photo.set({ size: [canvas.width, canvas.height], time, crop: part });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Signals once the graphics chip has finished a picture, and when that was asked for. */
  let fence: WebGLSync | null = null;
  let asked = 0;
  let drawn = false;
  let inView = true;
  let last = 0;
  // A picture that was asked for before a pause says nothing about the speed.
  const forget = () => {
    gl.deleteSync(fence);
    fence = null;
  };

  return new Promise<void>((_, fail) => {
    const frame = (now: number) => {
      if (fence) {
        if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return;
        forget();
        if (!drawn) {
          drawn = true;
          shown();
        }
        const size = pace(now - asked);
        if (size === 'slow') return slow();
        scale = size;
      }
      // The first picture is drawn even out of view, so that it's there to fade in. One more is
      // needed when the size changes while the room stands still.
      if (drawn && (!inView || (paused() && !resized))) return;
      if (now - last < BETWEEN || !canvas.clientWidth || !canvas.clientHeight) return;
      const seconds = (now - last) / 1000;
      const passed = Math.min(0.1, seconds);
      // Nothing has moved yet in the first picture, which is what the still one shows.
      if (drawn) time += passed;
      last = now;
      for (const i of [0, 1]) followed[i] += (mouse[i] - followed[i]) * passed * 2;
      const lit = goal() < 0 ? chosen() : goal();
      for (const i of brightness.keys()) {
        brightness[i] += ((i === lit ? 1 : REST) - brightness[i]) * (1 - Math.exp(-passed * 14));
      }
      const turned = resized;
      if (!sizes || resized || sizes.scale !== scale) {
        sizes?.free();
        sizes = makeSizes(scale);
        resized = false;
      }
      // However slow the room is, a flight takes no longer.
      drawRoom(sizes, fly(sizes, seconds, turned));
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      asked = now;
      // It may never have left, when a project is closed and opened again between two pictures.
      if (flight.done === 1 && flight.end >= 0) arrived();
    };
    const next = (now: number) => {
      if (signal.aborted) return;
      requestAnimationFrame(next);
      try {
        frame(now);
      } catch (error) {
        fail(error);
      }
    };

    const size = new ResizeObserver(() => (resized = true));
    size.observe(canvas);
    const view = new IntersectionObserver(([{ isIntersecting }]) => {
      inView = isIntersecting;
      forget();
    });
    view.observe(canvas);
    signal.addEventListener('abort', () => {
      size.disconnect();
      view.disconnect();
    });
    document.addEventListener('visibilitychange', forget, { signal });
    addEventListener(
      'pointermove',
      ({ clientX, clientY, pointerType }) => {
        if (pointerType !== 'mouse') return;
        mouse[0] = (clientX / innerWidth) * 2 - 1;
        mouse[1] = 1 - (clientY / innerHeight) * 2;
      },
      { signal },
    );
    requestAnimationFrame(next);
  });
}
