// ARSessionView.kt
// Native GLSurfaceView + ARCore renderer.
// Shows the AR camera feed and runs the GL projection loop.

package com.arsession

import android.content.Context
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.view.Surface
import android.view.WindowManager
import com.google.ar.core.*
import com.google.ar.core.exceptions.CameraNotAvailableException
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

class ARSessionView(context: Context, appContext: AppContext) :
    ExpoView(context, appContext), GLSurfaceView.Renderer {

    private val glView = GLSurfaceView(context)
    private val backgroundRenderer = BackgroundRenderer()
    private var projectionMatrix = FloatArray(16)
    private var viewMatrix = FloatArray(16)
    private var displayRotation = Surface.ROTATION_0

    init {
        glView.setEGLContextClientVersion(2)
        glView.setRenderer(this)
        glView.renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        addView(glView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))

        // Start the session when the view is created
        ARSessionManager.startSession(context)
    }

    // ── GLSurfaceView.Renderer ────────────────────────────────────────────────

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        backgroundRenderer.createOnGlThread()
        ARSessionManager.session?.setCameraTextureName(backgroundRenderer.textureId)
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        ARSessionManager.viewWidth = width
        ARSessionManager.viewHeight = height

        val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
        @Suppress("DEPRECATION")
        displayRotation = wm?.defaultDisplay?.rotation ?: Surface.ROTATION_0
        ARSessionManager.session?.setDisplayGeometry(displayRotation, width, height)
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val session = ARSessionManager.session ?: return
        try {
            val frame = session.update()
            ARSessionManager.currentFrame = frame

            // Draw the live camera feed as the background quad
            backgroundRenderer.draw(frame)

            // Update projection matrices for getProjectedPositions()
            val camera = frame.camera
            camera.getProjectionMatrix(projectionMatrix, 0, 0.1f, 100f)
            camera.getViewMatrix(viewMatrix, 0)
            ARSessionManager.lastProjMatrix = projectionMatrix.clone()
            ARSessionManager.lastViewMatrix = viewMatrix.clone()
        } catch (e: CameraNotAvailableException) {
            android.util.Log.e("ARSessionView", "Camera not available: ${e.message}")
        } catch (e: Exception) {
            android.util.Log.e("ARSessionView", "onDrawFrame error: ${e.message}")
        }
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        ARSessionManager.pauseSession()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        ARSessionManager.resumeSession()
    }
}
