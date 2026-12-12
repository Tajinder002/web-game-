# Cluck Royale

A 3D last-bird-standing game for desktop Chrome. Pick a bird, blast eggs and dodge the pink ring on a tiny tropical island. Supports 2–8 friends, optional bots and offline solo practice.

## Play in Chrome

1. Download this branch with **Code → Download ZIP**, extract it and double-click **index.html**. Each friend needs the same version. No build is needed.
2. Choose your nickname and character. Try **Play vs Bots** offline, or choose **Create Room**.
3. Send the six-character code to your friends. They choose **Join Room** and enter it. The host chooses whether to add bots and clicks **Start Match**.
4. Click the arena to capture the mouse. Keep the host tab open and in the foreground. The host runs the match. After a round, the host can choose **Back to Room** to play again.

Direct online rooms use PeerJS Cloud to introduce browsers, then exchange match data over WebRTC. Share codes only with friends you trust. A peer connection can reveal network addresses to the other players. Connections depend on public signaling availability and the networks on both ends. If creating or joining a room fails, use the server below.

## Play on the same Wi-Fi

Install Node.js 22 or later on **one** computer, open a terminal in this folder and run the following.

```sh
npm ci
npm start
```

The host opens <http://localhost:8080>. Everyone else opens the **Same Wi-Fi** address printed in the terminal. Use the room buttons as above. All players must open the server page for this mode. Rooms created from the downloaded file use a separate network.

The included Node server serves the game and forwards WebSocket messages. It can also run as one Node web service with WebSocket support, using `npm ci` to install and `npm start` to serve on the host's `PORT`. All players use that service's HTTPS URL. Rooms live in memory and disappear when the host leaves or the process stops. This is a casual friends game with a player-hosted simulation.

## Controls

| Action | Keyboard or mouse |
| --- | --- |
| Move | W A S D |
| Aim horizontally | Mouse or left/right arrows |
| Fire | Hold left click or F |
| Sprint and jump | Shift and Space |
| Egg Blaster, Pea Popper, Corn Cannon | 1, 2, 3 |
| Reload | R |
| Honk and dance | Q |
| Release mouse / match menu | Esc |

The reticle turns pink when a bird is lined up. Jump over incoming shots. Red boxes restore health, blue boxes add shields. The ring starts closing after 12 seconds. Stay inside it to survive. The last bird wins.

## Development

Run `npm ci` once. Edit the files under `src/`, run `npm test` and `npm run build`, then reopen `index.html` or restart the server. The build includes the fonts and all client code, with third-party notices at the end of the file. The scene and sound effects are generated in code.
