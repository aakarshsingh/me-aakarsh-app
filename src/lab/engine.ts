// Draws the room from shapes.ts with the shaders in shaders.ts, over the still picture and
// from the same place. start.ts decides whether it runs, and asks for this file only then.
import { depth, everywhere, haze, photo, placing, room } from './shaders';
import { boxes, NUMBERS, unit } from './shapes';

type Vector = [number, number, number];

interface Options {
  /** The still picture under the room, which shows which part of it is in view. */
  picture: HTMLImageElement;
  /** Takes how long a picture took, and gives the size for the next one. */
  pace: (ms: number) => number | 'slow';
  /** Stops it. */
  signal: AbortSignal;
  /** The first picture is there. */
  shown: () => void;
  /** It can't keep up. */
  slow: () => void;
}

/** Where the camera stands, what it looks at, and how far it's zoomed in. */
const FRONT = { from: [-0.9, 1.95, -3.5] as Vector, to: [0.12, 1.02, 1.9] as Vector, zoom: 1.5 };
/** The least time between two pictures, in milliseconds. More would only use the battery. */
const BETWEEN = 26;
/** The most dots that are drawn. */
const DOTS = 2e6;
const NEAR = 0.08;
const FAR = 70;
/** The floor's reflection and the haze are drawn smaller. Larger ones are what's slow. */
const REFLECTION = 0.4;
const HAZE = 1 / 3;
const SHADOWS = [2048, 1024] as const;
/** The pictures on the five screens. */
const SCREEN = [640, 512] as const;
const SCREENS = 5;

// Vectors, and matrices by column.
const minus = (a: Vector, b: Vector) => a.map((value, i) => value - b[i]) as Vector;
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unitOf = (a: Vector) => a.map((value) => value / Math.hypot(...a)) as Vector;
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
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
  const right = unitOf(cross([0, 1, 0], ahead));
  const up = cross(ahead, right);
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

/** The part of the still picture that's in view, as `object-fit: cover` and
    `object-position` leave it. Measured from the bottom left. */
function cropOf(picture: HTMLImageElement) {
  const whole = Number(picture.getAttribute('width')) / Number(picture.getAttribute('height'));
  const shown = picture.clientWidth / picture.clientHeight;
  const [x, y] = getComputedStyle(picture).objectPosition.split(' ').map((part) => parseFloat(part) / 100);
  const width = Math.min(1, shown / whole);
  const height = Math.min(1, whole / shown);
  return { whole, crop: [x * (1 - width), (1 - y) * (1 - height), width, height] };
}

/** An empty page in a browser window of the time. */
function emptyPage() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = SCREEN;
  const page = canvas.getContext('2d')!;
  const fill = (colour: string, x: number, y: number, width: number, height: number) => {
    page.fillStyle = colour;
    page.fillRect(x, y, width, height);
  };
  fill('#008080', 0, 0, 640, 512);
  fill('#404040', 22, 22, 600, 440);
  fill('#c0c0c0', 20, 20, 600, 440);
  fill('#000080', 24, 24, 592, 28);
  fill('#c0c0c0', 590, 28, 22, 20);
  fill('#fff', 86, 62, 524, 22);
  fill('#fff', 26, 94, 588, 342);
  fill('#c0c0c0', 0, 478, 640, 34);
  return canvas;
}

/** Draws the room until `signal` stops it. */
export async function run(gl: WebGL2RenderingContext, { picture, pace, signal, shown, slow }: Options) {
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
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, ...SCREEN, SCREENS);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const page = emptyPage();
  for (let screen = 0; screen < SCREENS; screen++) {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, screen, ...SCREEN, 1, gl.RGBA, gl.UNSIGNED_BYTE, page);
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
    return { full, small, soft, textures, framebuffers, free, scale, ...cropOf(picture) };
  }
  let sizes: ReturnType<typeof makeSizes> | undefined;
  /** Whether the canvas has another size than before. */
  let resized = true;
  let scale = 1;

  let time = 0;
  /** Where the mouse is, from -1 to 1, and how far the camera has followed it. */
  const mouse = [0, 0];
  const followed = [0, 0];

  function drawRoom({ full, small, soft, textures, framebuffers, whole, crop }: ReturnType<typeof makeSizes>) {
    const { from, to, zoom } = FRONT;
    const eye: Vector = [
      from[0] + followed[0] * 0.2 + Math.sin(time * 0.31) * 0.048,
      from[1] + followed[1] * 0.12 + Math.sin(time * 0.43) * 0.032,
      from[2],
    ];
    const { right, up, ahead, matrix } = look(eye, unitOf(minus(to, eye)));
    // Only the part in view is drawn, so it's the same as in the still picture.
    const [x, y, width, height] = crop;
    const lens = [
      zoom / whole / width, 0, 0, 0,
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
    room.set({ time, eye, fromSun: FROM_SUN, chair: [0, 0] });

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
    haze.set({ size: soft, time, crop, eye, right, up, ahead, lens: [whole / zoom, 1 / zoom] });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(photo.program);
    photo.texture('picture', 0, textures.picture);
    photo.texture('light', 1, textures.haze);
    photo.set({ size: [canvas.width, canvas.height], time, crop });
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
      // The first picture is drawn even out of view, so that it's there to fade in.
      if ((drawn && !inView) || now - last < BETWEEN || !canvas.clientWidth || !canvas.clientHeight) return;
      const passed = Math.min(0.1, (now - last) / 1000);
      // Nothing has moved yet in the first picture, which is what the still one shows.
      if (drawn) time += passed;
      last = now;
      for (const i of [0, 1]) followed[i] += (mouse[i] - followed[i]) * passed * 2;
      if (!sizes || resized || sizes.scale !== scale) {
        sizes?.free();
        sizes = makeSizes(scale);
        resized = false;
      }
      drawRoom(sizes);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      asked = now;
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
