Feature: Muting everybody in a running video call
  As a moderator of a video call
  I want "mute all" to mute only whom it would really mute
  So that I never mute somebody who moderates, also when that changed while I was choosing

  # LiveKit cannot run here (see README.md): the call runs in the real page on a stand-in for its
  # client library (cypress/support/fakeLiveKit.js), and what another moderator changes arrives
  # as the room's metadata, as the server would send it. "Mute all" itself is answered without the
  # server, which would need LiveKit; what the server spares is tested there
  # (videoCallModeration.spec.ts).

  Background:
    Given the following "users" are in the database:
      | slug  | email             | password | id    | name  | termsAndConditionsAgreedVersion |
      | alice | alice@example.org | 1234     | alice | Alice | 0.0.4                           |
    And the following "groups" are in the database:
      | id         | name       | slug       | ownerId | template | description                                                                                                          |
      | call-group | Call Group | call-group | alice   | public   | This is a public group for end-to-end testing of muting everybody in a video call. The description must be over 100 chars. |
    And "alice" is a member of group "call-group"
    And I am logged in as "alice"
    And the video call of group "call-group" runs with:
      | userId | name | micOn |
      | bob    | Bob  | true  |
      | carl   | Carl | true  |
      | dora   | Dora | false |
    And in the video call "alice" moderates

  Scenario: Whoever becomes a moderator while "mute all" is open is spared at once
    When I join the video call of group "call-group"
    And I open the participants of the video call
    And I choose whom to mute
    Then "mute all" would mute "2"
    And "bob" can be muted
    And "dora" cannot be muted, as "Microphone already off"
    When in the video call "alice" and "bob" moderate
    Then "bob" cannot be muted, as "Moderators are not muted"
    And "mute all" would mute "1"
    When in the video call everybody moderates
    Then "carl" cannot be muted, as "Moderators are not muted"
    And "mute all" would mute nobody
    When in the video call "alice" moderates
    Then "bob" can be muted
    When I mute them
    # Dora's microphone is off: named, so she is not told of a mute that did nothing.
    Then "mute all" was asked to spare only "alice, dora"

  Scenario: "Mute all" is offered only where it would mute somebody
    When I join the video call of group "call-group"
    And I open the participants of the video call
    Then "mute all" is offered
    When in the video call everybody moderates
    Then "mute all" is not offered
