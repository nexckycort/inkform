import { flashOptions, type LibraryItem } from '@inkform/core'
import { useMemo } from 'react'
import { FlatList, View } from 'react-native'
import { Button, s } from '../components/ui'
import { Text } from '../locale'
import { styles } from './library-details'

type Filter = { category: string; tag: string }

export function FlashFilters({
  items,
  filter,
  set,
}: {
  items: readonly LibraryItem[]
  filter: Filter
  set: (filter: Filter) => void
}) {
  const options = useMemo(() => flashOptions(items), [items])
  function choices(key: keyof Filter, title: string, labels: string[]) {
    if (!labels.length) return null
    return (
      <View style={styles.section}>
        <Text style={s.small}>{title}</Text>
        <FlatList
          horizontal
          keyboardShouldPersistTaps='handled'
          data={labels}
          keyExtractor={(label) => label}
          contentContainerStyle={styles.section}
          ListHeaderComponent={
            <Button
              label='All'
              active={!filter[key]}
              onPress={() => set({ ...filter, [key]: '' })}
            />
          }
          renderItem={({ item }) => (
            <Button
              literal
              label={item}
              active={item === filter[key]}
              onPress={() =>
                set({ ...filter, [key]: item === filter[key] ? '' : item })
              }
            />
          )}
        />
      </View>
    )
  }
  return (
    <>
      {choices('category', 'Category', options.categories)}
      {choices('tag', 'Tags', options.tags)}
    </>
  )
}
