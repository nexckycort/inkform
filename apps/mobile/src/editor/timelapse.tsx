import type { Studio } from '@inkform/core'
import { useEffect, useMemo, useState } from 'react'
import { View, useWindowDimensions } from 'react-native'
import { exportVideo, InkCanvas, run } from '../../modules/inkform-engine/src'
import { videoPlan } from '../../modules/inkform-engine/src/timelapse'
import { Button, s } from '../components/ui'
import { Alert, Text } from '../locale'
import { replayFrames } from './replay'

type Props = {
  project: Studio
  close: () => void
  task: (label: string, action: () => Promise<void>) => Promise<void>
}

export function Timelapse({ project, close, task }: Props) {
  const [step, setStep] = useState<number>()
  const frames = useMemo(() => replayFrames(project), [project])
  const { width, height } = useWindowDimensions()
  useEffect(() => {
    if (step === undefined) return undefined
    const last = step >= project.index
    const timer = setTimeout(
      () => setStep(last ? undefined : step + 1),
      last ? 1500 : 350
    )
    return () => clearTimeout(timer)
  }, [step, project.index])
  if (project.index === 0) return null

  function share(format: 'mp4' | 'png') {
    const video = format === 'mp4'
    close()
    void task('Exporting time-lapse', async () => {
      const { path } = video
        ? await exportVideo(videoPlan(frames))
        : await run('timelapse', { frames })
      const { default: Share } = await import('react-native-share')
      await Share.open({
        url: 'file://' + path,
        type: video ? 'video/mp4' : 'image/png',
        failOnCancel: false,
      })
    })
  }

  function chooseFormat() {
    setStep(undefined)
    Alert.alert(
      'Export time-lapse',
      'Includes the original and all retained steps through your selection. Check earlier steps for private photos before sharing.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Animated PNG', onPress: () => share('png') },
        { text: 'MP4 video', onPress: () => share('mp4') },
      ]
    )
  }

  const scene = step === undefined ? undefined : frames[step]
  const scale = scene
    ? Math.min(
        (width - 80) / scene.width,
        Math.min(height * 0.2, 160) / scene.height
      )
    : 1
  const ratio = scene
    ? Math.min(1, 460 / Math.max(scene.width, scene.height))
    : 1
  return (
    <>
      {scene && (
        <View style={s.center}>
          <InkCanvas
            style={{ width: scene.width * scale, height: scene.height * scale }}
            frameData={JSON.stringify({
              scene,
              w: Math.max(1, Math.round(scene.width * ratio)),
              h: Math.max(1, Math.round(scene.height * ratio)),
              draft: false,
            })}
          />
          <Text style={s.small}>
            {(step ?? 0) + 1} / {project.index + 1}
          </Text>
        </View>
      )}
      <View style={s.row}>
        <Button
          style={s.fill}
          label={scene ? 'Stop replay' : 'Replay edits'}
          onPress={() => setStep(scene ? undefined : 0)}
        />
        <Button
          style={s.fill}
          label='Export time-lapse'
          onPress={chooseFormat}
        />
      </View>
    </>
  )
}
