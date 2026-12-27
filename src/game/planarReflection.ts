import * as THREE from 'three';

/**
 * Real-time Planar Water Reflection helper using a virtual mirrored PerspectiveCamera
 * and oblique near-plane clipping (matching Three.js Reflector geometry math),
 * with frame-throttled updates and transparent-FX exclusion for 150+ FPS performance.
 */
export class PlanarWaterReflector {
  public readonly renderTarget: THREE.WebGLRenderTarget;
  public readonly textureMatrix = new THREE.Matrix4();
  public enabled = true;

  private readonly reflectorPlane = new THREE.Plane();
  private readonly normal = new THREE.Vector3(0, 1, 0);
  private readonly reflectorWorldPosition = new THREE.Vector3();
  private readonly cameraWorldPosition = new THREE.Vector3();
  private readonly rotationMatrix = new THREE.Matrix4();
  private readonly lookAtPosition = new THREE.Vector3(0, 0, -1);
  private readonly clipPlane = new THREE.Vector4();
  private readonly view = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly q = new THREE.Vector4();
  private readonly virtualCamera = new THREE.PerspectiveCamera();

  private readonly planeY: number;
  private frameSkipCounter = 0;
  private hasRenderedOnce = false;

  constructor(planeY: number, resolution = 384) {
    this.planeY = planeY;
    this.renderTarget = new THREE.WebGLRenderTarget(resolution, resolution, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    this.renderTarget.texture.generateMipmaps = false;
  }

  public invalidate(): void {
    this.hasRenderedOnce = false;
    this.frameSkipCounter = 0;
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    waterMesh: THREE.Mesh,
    skipObjects?: THREE.Object3D[],
    updateInterval = 3,
  ): void {
    if (!this.enabled) return;

    // Only render planar reflection when camera is above the water surface
    if (camera.position.y <= this.planeY + 0.05) return;

    this.reflectorWorldPosition.set(0, this.planeY, 0);
    this.cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);

    this.normal.set(0, 1, 0);
    this.view.subVectors(this.reflectorWorldPosition, this.cameraWorldPosition);
    if (this.view.dot(this.normal) > 0) return;

    this.view.reflect(this.normal).negate();
    this.view.add(this.reflectorWorldPosition);

    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAtPosition.set(0, 0, -1).applyMatrix4(this.rotationMatrix);
    this.lookAtPosition.add(this.cameraWorldPosition);

    this.target.subVectors(this.reflectorWorldPosition, this.lookAtPosition);
    this.target.reflect(this.normal).negate();
    this.target.add(this.reflectorWorldPosition);

    this.virtualCamera.position.copy(this.view);
    this.virtualCamera.up.set(0, 1, 0);
    this.virtualCamera.up.applyMatrix4(this.rotationMatrix);
    this.virtualCamera.up.reflect(this.normal);
    this.virtualCamera.lookAt(this.target);

    this.virtualCamera.far = camera.far;
    this.virtualCamera.near = camera.near;
    this.virtualCamera.fov = camera.fov;
    this.virtualCamera.aspect = camera.aspect;
    this.virtualCamera.updateMatrixWorld();
    this.virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    // Always keep projective texture matrix synced to current camera pose
    // so even throttled reflection frames track camera rotation smoothly at 150+ FPS
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    this.textureMatrix.multiply(this.virtualCamera.projectionMatrix);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);

    // Throttle full-scene reflection re-renders (water ripples mask 40-50Hz updates seamlessly)
    if (this.hasRenderedOnce && updateInterval > 1) {
      this.frameSkipCounter = (this.frameSkipCounter + 1) % updateInterval;
      if (this.frameSkipCounter !== 0) {
        return;
      }
    }
    this.hasRenderedOnce = true;

    // Apply oblique near-plane clipping so underwater geometry never leaks into reflection
    this.reflectorPlane.setFromNormalAndCoplanarPoint(
      this.normal,
      this.reflectorWorldPosition,
    );
    this.reflectorPlane.applyMatrix4(this.virtualCamera.matrixWorldInverse);

    this.clipPlane.set(
      this.reflectorPlane.normal.x,
      this.reflectorPlane.normal.y,
      this.reflectorPlane.normal.z,
      this.reflectorPlane.constant,
    );

    const projectionMatrix = this.virtualCamera.projectionMatrix;
    this.q.x =
      (Math.sign(this.clipPlane.x) + projectionMatrix.elements[8]) /
      projectionMatrix.elements[0];
    this.q.y =
      (Math.sign(this.clipPlane.y) + projectionMatrix.elements[9]) /
      projectionMatrix.elements[5];
    this.q.z = -1.0;
    this.q.w =
      (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];

    this.clipPlane.multiplyScalar(2.0 / this.clipPlane.dot(this.q));
    projectionMatrix.elements[2] = this.clipPlane.x;
    projectionMatrix.elements[6] = this.clipPlane.y;
    projectionMatrix.elements[10] = this.clipPlane.z + 1.0;
    projectionMatrix.elements[14] = this.clipPlane.w;

    const currentRenderTarget = renderer.getRenderTarget();
    const currentShadowAutoUpdate = renderer.shadowMap.autoUpdate;
    const currentShadowNeedsUpdate = renderer.shadowMap.needsUpdate;
    const currentXrEnabled = renderer.xr.enabled;
    const wasVisible = waterMesh.visible;

    waterMesh.visible = false;
    const prevSkipVis: boolean[] = [];
    if (skipObjects) {
      for (let i = 0; i < skipObjects.length; i++) {
        prevSkipVis[i] = skipObjects[i].visible;
        skipObjects[i].visible = false;
      }
    }

    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;

    renderer.setRenderTarget(this.renderTarget);
    renderer.state.buffers.depth.setMask(true);
    if (!renderer.autoClear) renderer.clear();
    renderer.render(scene, this.virtualCamera);

    waterMesh.visible = wasVisible;
    if (skipObjects) {
      for (let i = 0; i < skipObjects.length; i++) {
        skipObjects[i].visible = prevSkipVis[i];
      }
    }
    renderer.xr.enabled = currentXrEnabled;
    renderer.shadowMap.autoUpdate = currentShadowAutoUpdate;
    renderer.shadowMap.needsUpdate = currentShadowNeedsUpdate;
    renderer.setRenderTarget(currentRenderTarget);
  }

  public dispose(): void {
    this.renderTarget.dispose();
  }
}
