import {
  tryOn,
  removeMask,
  type ImageFile,
  type LetteringSpec,
  editLayer,
  type PrintOptions,
  aimLight,
  moveGroup,
  separate,
  separateElements,
  setSkinMask,
  commit,
  flatten,
  initial,
  layer,
  sample,
  Scene,
  Studio,
} from '@inkform/core'
import { en } from '@inkform/i18n'
import { palette } from '@inkform/theme'
import Check from 'lucide-react-native/icons/check'
import Download from 'lucide-react-native/icons/download'
import History from 'lucide-react-native/icons/history'
import ImagePlus from 'lucide-react-native/icons/image-plus'
import Redo2 from 'lucide-react-native/icons/redo-2'
import Undo2 from 'lucide-react-native/icons/undo-2'
import X from 'lucide-react-native/icons/x'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  NativeModules,
  Modal,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native'
import { pick, run } from '../../modules/inkform-engine/src'
import { Button, Logo, mint, s } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Text, Pressable, Alert, useLocale } from '../locale'
import { BodyPreview } from './body-preview'
import { cleanBrush } from './brush-tools'
import { ColorPanel } from './color-panel'
import { createDraft } from './draft'
import { ExportSheet } from './export-sheet'
import { Lettering } from './lettering'
import { Library } from './library'
import { LivePreview } from './live'
import { Looks } from './looks'
import { importPsd, exportPsd } from './psd'
import Stage from './stage'
import {
  StudioMenu,
  type StudioAction,
  openFile,
  saveFile,
  keepCanvas,
} from './studio-menu'
import { Timelapse } from './timelapse'
import { Angle, BrushTools, Layers, Lighting, Tool, Toolbar } from './tools'
import { WrapPanel } from './wrap-panel'

const fail = (area: string, e: unknown) => {
  reportError(area, e)
  Alert.alert('Inkform', e instanceof Error ? e.message : String(e))
}
export default function Editor({
  studio,
  root,
}: {
  studio: Studio
  root: string
}) {
  const { t } = useLocale()
  const [sheet, show] = useState<
    'body' | 'menu' | 'library' | 'lettering' | 'live' | 'editText'
  >()
  const close = () => show(undefined)
  const [project, setProject] = useState(studio)
  const [tool, setTool] = useState<Tool>('light')
  const [collapsed, setCollapsed] = useState(false)
  function choose(next: Tool) {
    setCollapsed(false)
    setTool(next)
  }
  const [busy, setBusy] = useState('')
  const [exporting, showExport] = useState(false)
  const [history, showHistory] = useState(false)
  const [selected, setSelected] = useState(0)
  const [lamp, setLamp] = useState(0)
  const [globalLight, setGlobalLight] = useState(true)
  function select(next: number) {
    setSelected(next)
    setGlobalLight(false)
  }
  const [sizes, setSizes] = useState([0.02, 0.09, 0.22])
  const [brush, paint] = useState(cleanBrush)
  const [draft] = useState(createDraft)
  const preview = draft.update
  const { width, height } = useWindowDimensions()
  const landscape = width > height
  const tablet = Math.min(width, height) >= 600
  const sidePanel = landscape || tablet
  const panelWidth =
    tablet && !landscape
      ? Math.max(280, Math.min(340, width * 0.37))
      : Math.min(400, width * 0.52)
  const base = project.entries[project.index]!.scene
  const index = Math.min(selected, base.layers.length - 1)
  const active = base.layers[index]!
  const original = project.entries[0]!.scene
  useEffect(() => {
    void run('save', { data: project }).catch((e) => fail('save', e))
  }, [project])
  function apply(next: Scene, title: string) {
    preview()
    setProject((current) => commit(current, next, title))
    paint((previous) => ({ ...previous, strokes: [] }))
  }
  function jump(next: number) {
    preview()
    paint(cleanBrush)
    setProject({ ...project, index: next })
    showHistory(false)
  }
  const edits = {
    base,
    draft,
    preview,
    apply,
    finish: () => {
      const next = draft.read()
      if (next)
        apply(
          next,
          tool === 'layers' || tool === 'wrap'
            ? 'Move layer'
            : tool === 'angle'
              ? 'Light angle · ' +
                (globalLight ? 'All' : 'Layer ' + (index + 1))
              : tool === 'color'
                ? 'Layer color'
                : globalLight
                  ? 'Lighting · All'
                  : 'Lighting · Layer ' + (index + 1)
        )
    },
  }
  async function task(label: string, action: () => Promise<void>) {
    setBusy(label)
    try {
      await action()
    } catch (e) {
      fail(label, e)
    } finally {
      setBusy('')
    }
  }
  function load(next: Studio) {
    preview()
    setProject(next)
    paint(cleanBrush)
    select(0)
    setGlobalLight(true)
    choose('light')
  }
  function addImage(image: ImageFile, name: string, lettering?: LetteringSpec) {
    apply(
      {
        ...base,
        layers: [
          ...base.layers,
          {
            ...layer(image.file, name),
            ...(lettering ? { lettering } : {}),
            scale: 0.6,
          },
        ],
      },
      'New layer'
    )
    select(base.layers.length)
    choose('layers')
  }
  function perform(action: StudioAction) {
    if (action === 'body' || action === 'library' || action === 'lettering')
      return show(action)
    close()
    if (action === 'upscale') {
      void task('Enlarging locally…', async () => {
        const image = await run('upscale', { scene: base })
        apply(
          flatten({ ...base, width: image.width, height: image.height }, [
            { file: image.file, name: 'Upscaled' },
          ]),
          'Local upscale'
        )
        select(0)
      })
      return
    }
    void task('Preparing project', async () => {
      if (action === 'exportPsd') return exportPsd(base)
      if (action === 'save') return saveFile(project)
      if (action === 'add') {
        const photo = await pick()
        if (photo) addImage(photo, 'Image ' + (base.layers.length + 1))
        return
      }
      const next =
        action === 'importPsd'
          ? await importPsd()
          : action === 'gallery'
            ? await pick().then((image) => image && initial(image))
            : action === 'open'
              ? await openFile()
              : sample()
      if (!next) return
      await keepCanvas(project, t('Recovered canvas'))
      load(next)
    })
  }
  function process(op: 'split' | 'cut' | 'erase') {
    const title = {
      split: 'Split by tone',
      cut: 'Extract layer',
      erase: 'Erase area',
    }[op]
    const go = () =>
      void task(title, async () => {
        const files = await run(op, {
          scene: base,
          strokes: brush.strokes,
        })
        apply(flatten(base, files), title)
        select(files.length - 1)
        choose(op === 'erase' ? 'brush' : 'layers')
      })
    if (op === 'split' || base.layers.length > 1) {
      Alert.alert(
        title,
        (op === 'split'
          ? 'Inkform will split the image into ink, shadows and color layers. '
          : '') +
          'This merges visible layers. You can restore the previous step in History.',
        [{ text: 'Cancel' }, { text: 'Continue', onPress: go }]
      )
    } else go()
  }
  function tryPhoto() {
    void task('Preparing placement', async () => {
      const photo = await pick()
      if (!photo) return
      const design = await run('snapshot', { scene: base })
      apply(tryOn(photo, design), 'Try on photo')
      select(1)
      choose('wrap')
    })
  }
  function fitWrap() {
    void task('Fitting to photo', async () => {
      const fit = await run('fitWrap', { scene: base, index })
      apply(editLayer(base, index, fit), 'Auto fit to photo')
    })
  }
  function share(
    print?: PrintOptions,
    transparent = false,
    direct = false,
    inkOnly = false
  ) {
    showExport(false)
    void task(print ? 'Preparing print' : 'Exporting PNG', async () => {
      const { path } = await run('export', {
        scene: base,
        print,
        transparent,
        inkOnly,
      })
      if (direct) {
        await NativeModules.InkOutput.print(path)
        return
      }
      const url = 'file://' + path
      const { default: Share } = await import('react-native-share')
      await Share.open({
        url,
        type:
          print?.format === 'svg'
            ? 'image/svg+xml'
            : print
              ? 'application/pdf'
              : 'image/png',
        failOnCancel: false,
        title: t('Export design'),
      })
    })
  }
  const target = globalLight ? -1 : index
  const light = (base.layers[target]?.lights ?? base.lights)[lamp]!
  const controls = {
    ...edits,
    root,
    selected: target,
    selectLayer: select,
    all: () => setGlobalLight(true),
    index: lamp,
    select: setLamp,
  }
  const panels = {
    light: <Lighting {...controls} />,
    color: (
      <ColorPanel
        {...edits}
        root={root}
        selected={index}
        selectLayer={select}
      />
    ),
    wrap: (
      <WrapPanel
        {...edits}
        selected={index}
        root={root}
        selectLayer={select}
        live={() => show('live')}
        fit={fitWrap}
        tryPhoto={tryPhoto}
        findSkin={() =>
          void task('Finding skin on this device…', async () => {
            const { file } = await run('skinMask', { scene: base, index })
            apply(setSkinMask(base, index, file), 'Keep on skin')
          })
        }
      />
    ),
    angle: <Angle {...controls} />,
    style: <Looks {...edits} />,
    layers: (
      <Layers
        {...edits}
        root={root}
        index={index}
        select={select}
        tryPhoto={tryPhoto}
        editText={() => show('editText')}
        add={() => perform('add')}
        isolate={(fill) => {
          const title = fill
            ? 'Separate and rebuild background'
            : 'Separate subject and background'
          void task(title, async () => {
            const files = await run('isolate', { scene: base, index, fill })
            apply(separate(base, index, files), title)
            select(index + 1)
          })
        }}
        elements={() =>
          void task('Separate elements', async () => {
            const masks = await run('elements', { scene: base, index })
            apply(separateElements(base, index, masks), 'Separate elements')
          })
        }
        split={() => process('split')}
      />
    ),
    brush: (
      <BrushTools
        base={base}
        index={index}
        apply={apply}
        task={task}
        select={select}
        sizes={sizes}
        bookmark={(i) =>
          setSizes(sizes.map((v, j) => (i === j ? brush.brush : v)))
        }
        value={brush}
        change={(patch) => paint((previous) => ({ ...previous, ...patch }))}
        process={process}
      />
    ),
  }
  const toolbar = (
    <Toolbar
      vertical={tablet}
      tool={tool}
      choose={(next) => {
        preview()
        if (tablet && next === tool) {
          setCollapsed(!collapsed)
          return
        }
        if (next === 'color') setGlobalLight(false)
        choose(next)
      }}
    />
  )
  return (
    <>
      <View
        style={[
          s.spread,
          {
            height: 60,
            paddingHorizontal: 12,
            borderBottomWidth: 1,
            borderColor: palette.line,
          },
        ]}
      >
        <Logo />
        <View style={[s.row, { gap: width < 390 ? 0 : 4 }]}>
          <Button
            variant='icon'
            icon={ImagePlus}
            label='Studio'
            onPress={() => show('menu')}
          />
          <Button
            variant='icon'
            icon={Undo2}
            label={en.undo}
            disabled={!project.index}
            onPress={() => jump(project.index - 1)}
          />
          <Button
            variant='icon'
            icon={Redo2}
            label={en.redo}
            disabled={project.index === project.entries.length - 1}
            onPress={() => jump(project.index + 1)}
          />
          <Button
            variant='icon'
            icon={History}
            label={en.history}
            onPress={() => showHistory(true)}
          />
          <Button
            variant={width < 365 ? 'icon' : 'primary'}
            style={{ marginLeft: 4, paddingHorizontal: width < 365 ? 10 : 14 }}
            icon={Download}
            label={en.export}
            onPress={() => showExport(true)}
          />
        </View>
      </View>
      <View style={[s.fill, { flexDirection: 'row' }]}>
        <View style={[s.fill, { flexDirection: sidePanel ? 'row' : 'column' }]}>
          <Stage
            key={
              original.layers[0]!.file + '-' + base.width + '-' + base.height
            }
            scene={base}
            original={original}
            draft={draft}
            tool={tool}
            selected={index}
            {...brush}
            setStrokes={(strokes) => paint((p) => ({ ...p, strokes }))}
            move={(x, y) =>
              preview(
                tool === 'layers' || tool === 'wrap'
                  ? moveGroup(base, index, x, y)
                  : aimLight(
                      base,
                      target,
                      lamp,
                      light.x + x * 2,
                      light.y + y * 2
                    )
              )
            }
            finish={edits.finish}
          />
          {!(tablet && collapsed) && (
            <View style={sidePanel ? { width: panelWidth } : undefined}>
              <ScrollView
                key={tool}
                alwaysBounceVertical={false}
                style={
                  sidePanel
                    ? undefined
                    : { flexGrow: 0, maxHeight: height * 0.48 }
                }
              >
                {panels[tool]}
              </ScrollView>
              {!tablet && toolbar}
            </View>
          )}
        </View>
        {tablet && toolbar}
      </View>
      <Modal
        visible={history}
        transparent
        animationType='slide'
        onRequestClose={() => showHistory(false)}
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: palette.scrim,
            justifyContent: 'flex-end',
          }}
          onPress={() => showHistory(false)}
        >
          <View
            style={[
              s.panel,
              {
                maxHeight: '75%',
                paddingBottom: 42,
                borderTopLeftRadius: 22,
                borderTopRightRadius: 22,
              },
            ]}
          >
            <View style={s.spread}>
              <Text style={s.h}>History</Text>
              <Button
                variant='icon'
                icon={X}
                label='Close'
                onPress={() => showHistory(false)}
              />
            </View>
            {history && (
              <Timelapse
                project={project}
                close={() => showHistory(false)}
                task={task}
              />
            )}
            <ScrollView>
              {project.entries
                .map((entry, i) => (
                  <Pressable
                    key={i}
                    style={[s.row, { paddingVertical: 14 }]}
                    onPress={() => jump(i)}
                  >
                    <Text style={s.small}>
                      {(i + 1).toString().padStart(2, '0')}
                    </Text>
                    <Text style={[s.text, s.fill]}>{entry.title}</Text>
                    {project.index === i && <Check color={mint} size={20} />}
                  </Pressable>
                ))
                .reverse()}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
      {exporting && (
        <ExportSheet
          scene={base}
          close={() => showExport(false)}
          share={share}
        />
      )}
      {sheet === 'menu' && (
        <StudioMenu scene={base} close={close} perform={perform} />
      )}
      {sheet === 'body' && <BodyPreview scene={base} close={close} />}
      {sheet === 'library' && (
        <Library project={project} root={root} load={load} close={close} />
      )}
      {(sheet === 'lettering' || sheet === 'editText') && (
        <Lettering
          initial={sheet === 'editText' ? active.lettering : undefined}
          masked={sheet === 'editText' && !!active.mask}
          add={(image, lettering) => {
            if (sheet === 'editText') {
              apply(
                editLayer(removeMask(base, index), index, {
                  file: image.file,
                  lettering,
                }),
                'Update lettering'
              )
            } else addImage(image, 'Lettering', lettering)
          }}
          close={close}
        />
      )}
      {sheet === 'live' && (
        <LivePreview
          scene={
            base.layers[0]?.name === 'Photo' && base.layers.length > 1
              ? { ...base, layers: base.layers.slice(1) }
              : base
          }
          close={close}
        />
      )}
      {busy ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            s.center,
            { backgroundColor: palette.scrim, gap: 14 },
          ]}
        >
          <ActivityIndicator color={mint} size='large' />
          <Text style={s.text}>{busy}</Text>
        </View>
      ) : null}
    </>
  )
}
