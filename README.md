# Cluck Royale

A cartoon multiplayer game for Chrome. Play offline against bots or create a private room for up to eight players. Pick Captain Rio, Nova Pop, Ace Dash or Mochi, then choose a crown, bunny ears or sunglasses in **Settings**.

![Flying over the island before a parachute drop](docs/flight.jpg)

## Choose a match

Open **Match Setup** on the home screen or in the host's lobby. Choose Easy, Normal or Hard bots, try giant heads, and set the weather to sunny, rain, night or a day/night cycle.

- **Battle Royale** has a shrinking ring and one winner. The ring starts closing after 18 seconds.
- **1v1, 2v2 and 4v4** split the room into Sun and Wave in alternating join order. The last team standing wins. Fill missing places with bots or bring a full group.
- **Team Deathmatch** starts the teams behind separate blocks. Four seconds after elimination you return at a random spot at least 32 units from opponents, with two seconds of protection. The game favors cover and avoids your last position. Race to 5, 10 or 15 KOs, or lead at the three-minute mark.

Outside Team Deathmatch, the host can enable a parachute start. Jump from the plane, steer toward the airport, school, hospital or mall, then explore 36 buildings across the 288-unit-wide island. Use stairs and gold ladders to reach rooftops. Doors and glass panels can break. Cross the shallow rivers on foot or use the bridges to drive between the forests. The mountains around the island are scenery.

## Play in Chrome

1. Download this branch with **Code → Download ZIP**, extract it and double-click **index.html**. Each friend needs the same version. No build is needed.
2. Choose your nickname and character. Try **Play vs Bots** offline, or choose **Create Room**.
3. Send the six-character code to your friends. They choose **Join Room** and enter it. The host chooses whether to add bots and clicks **Start Match**.
4. Click the arena to capture the mouse. Keep the room creator’s tab open. When playing from downloaded files, the creator’s browser runs the match and should stay in the foreground. After a round, the host can choose **Back to Room** to play again.

Direct online rooms use PeerJS Cloud to introduce browsers, then exchange match data over WebRTC. Share codes only with friends you trust. A peer connection can reveal network addresses to the other players. Connections depend on public signaling availability and the networks on both ends. If creating or joining a room fails, use the server below.

## Share through Render

The root `render.yaml` on the `cluck-royale` branch defines a single Node web service. Select that branch for the Blueprint and keep the path as `render.yaml`. Once the service is live, send friends its HTTPS address. Everyone should refresh the same address after an update and use a **new** room code. A downloaded file and a hosted page use different room networks.

## Play with a phone and a computer

Open the same hosted game link on both devices. Either player can create a room. The other taps **Join Room** and enters the six-character code. Turn the phone sideways for a wider view. Touch controls and Low graphics are selected automatically on phones. You can change both in **Settings**.

- Move with the left stick. Push it all the way to sprint. Swipe the play area to look around.
- Tap **Drop** on the plane. Steer with the stick and hold **Dive** to land faster.
- Tap **Aim** to toggle zoom. Hold **Fire** and drag to turn while moving. Tap **Reload** or **Swap** as needed.
- Tap **Duck** or **Crawl** again to stand. Use **Bag** for items and **Use** for doors and vehicles. Hold **Use** to revive a teammate.
- Hold **Score** for the leaderboard. Tap **View** to change perspective.

## Play on the same Wi-Fi

Install Node.js 22 or later on **one** computer, open a terminal in this folder and run the following.

```sh
npm ci
npm start
```

The host opens <http://localhost:8080>. Everyone else opens the **Same Wi-Fi** address printed in the terminal. Use the room buttons as above. All players must open the server page for this mode. Rooms created from the downloaded file use a separate network.

The included Node server runs each hosted match and sends updates directly to the players over WebSockets. It can also run as one Node web service with WebSocket support, using `npm ci` to install and `npm start` to serve on the host's `PORT`. All players use that service's HTTPS URL. Rooms live in memory and disappear when the host leaves or the process stops.

## Controls

| Action | Keyboard or mouse |
| --- | --- |
| Move or drive | W A S D |
| Look and aim | Mouse or arrow keys |
| First-person or third-person view | V |
| Zoom | Hold right mouse button |
| Fire | Tap or hold left click, including while zoomed, or press F |
| Sprint or descend faster | Shift |
| Jump, deploy parachute or climb a ladder | Space |
| Crouch, crawl or slide while running | C, Z or Shift + C |
| Open door, enter or leave vehicle, climb | E |
| Revive a nearby teammate | Hold E |
| Egg Blaster, Pea Popper or Corn Cannon | 1, 2 or 3 |
| Reload | R |
| Backpack | I |
| Medkit, armor, banana peel or chicken dash | 4, 5, 6 or 7 |
| Honk and dance | Q |
| Live leaderboard | Hold Tab |
| Switch spectator target | [ or ] |
| Release mouse or open match menu | Esc |

Gold supply drops double backpack space from six to twelve slots. Drop a banana peel for a slippery surprise, or turn into a fast chicken for nine seconds. On a touchscreen, use the left stick to move, swipe the right side to look around and tap **Bag** to use items.

## Multiplayer performance

On Render and the same Wi-Fi server, the game runs at 60 simulation steps per second and sends up to 20 updates per second to each player. A slow or backgrounded room creator no longer sets the pace for everyone. Each browser predicts its own movement immediately and smooths other players’ movement between updates. A stalled connection only slows updates for that player.

Turn on **FPS & ping** in **Settings**. The **Server** label next to the ping confirms the hosted version is running. Ping measures the round trip to the game server. If FPS is low, try Low graphics. Very high ping or a connection outage can still cause missed movement and delayed hit feedback.

## Development

Run `npm ci` once. Edit the files under `src/`, run `npm test` and `npm run build`, then reopen `index.html` or restart the server. The build includes the fonts and all client code, with third-party notices at the end of the file. The scene and sound effects are generated in code.
