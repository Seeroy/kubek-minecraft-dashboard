export const worldMapTranslations = {
  title: "World map",
  description: "BlueMap from the server folder, opens while the server is stopped too",
  noServer: "Select a server to see its map",
  reload: "Reload",
  openInTab: "Open in a new tab",
  failed: "That did not work",
  unsupported: {
    title: "This core has no map support",
    description: "BlueMap runs as a plugin on Paper and its forks or as a mod on Fabric and Quilt",
  },
  not_installed: {
    title: "BlueMap is not installed",
    description: "The panel downloads a fitting version from Modrinth",
    action: "Install BlueMap",
  },
  needs_start: {
    titleRunning: "Restart the server",
    descriptionRunning: "BlueMap writes its settings on the next start",
    titleStopped: "Start the server",
    descriptionStopped: "BlueMap writes its settings on the first start",
  },
  needs_consent: {
    title: "A download needs your permission",
    description: "BlueMap takes textures from the game client and downloads it from Mojang. By allowing this you accept the Minecraft EULA",
    action: "Allow the download",
    eula: "Read the Minecraft EULA",
  },
  rendering: {
    titleRunning: "BlueMap is drawing the map",
    descriptionRunning: "The map shows up on its own, the first render of a big world takes a few minutes",
    titleStopped: "The map is not drawn yet",
    descriptionStopped: "Start the server so BlueMap can render the world",
  },
};
