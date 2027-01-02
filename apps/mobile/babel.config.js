const nexoKey = ({ types }) => ({
  visitor: {
    MemberExpression(path) {
      if (path.matchesPattern('process.env.NEXO_KEY'))
        path.replaceWith(types.valueToNode(process.env.NEXO_KEY))
    },
  },
})

module.exports = (api) => {
  api.cache.using(() => process.env.NEXO_KEY)
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: [nexoKey],
  }
}
