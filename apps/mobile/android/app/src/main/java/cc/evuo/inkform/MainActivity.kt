package cc.evuo.inkform

import android.view.MotionEvent
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.bridge.Arguments
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  override fun getMainComponentName(): String = "Inkform"

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.getToolType(0) == MotionEvent.TOOL_TYPE_STYLUS &&
        (event.actionMasked == MotionEvent.ACTION_DOWN || event.actionMasked == MotionEvent.ACTION_MOVE)) {
      val sample = Arguments.createMap().apply {
        putInt("identifier", event.getPointerId(0))
        putDouble("time", event.eventTime.toDouble())
        putDouble("pressure", event.pressure.toDouble())
      }
      reactHost?.currentReactContext?.emitDeviceEvent("InkStylusPressure", sample)
    }
    return super.dispatchTouchEvent(event)
  }

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)
}
