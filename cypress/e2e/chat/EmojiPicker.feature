Feature: The emoji picker of the chat
  As somebody writing in a chat
  I want to see the whole emoji picker
  So that I can search and pick from all of it, also in a narrow chat (#10838)

  Background:
    Given the following "users" are in the database:
      | slug  | email             | password | id    | name  | termsAndConditionsAgreedVersion |
      | alice | alice@example.org | 1234     | alice | Alice | 0.0.4                           |
      | bob   | bob@example.org   | 1234     | bob   | Bob   | 0.0.4                           |
    And I am logged in as "alice"

  # The floating chat window is narrower than the picker hung at its button reached; in a low
  # window the library itself put it off the chat.
  Scenario Outline: In the floating chat window of a <width> by <height> window, the picker lies inside the chat
    Given the window is <width> by <height> pixels
    When I open the chat with "bob" from his profile
    And I open the emoji picker of the message field
    Then the whole emoji picker lies inside the chat, above the message field

    Examples:
      | width | height |
      | 1280  | 800    |
      | 820   | 800    |
      | 1000  | 600    |

  # The library loads its emojis from cdn.jsdelivr.net unless it is told where else to look. The
  # chat then failed whenever the CDN refused, and every visitor's browser asked a third party.
  Scenario: The emojis come from our own server
    Given cdn.jsdelivr.net refuses the emoji data
    When I open the chat with "bob" from his profile
    And I open the emoji picker of the message field
    Then the emoji picker shows emojis
    And no emoji data was requested from cdn.jsdelivr.net

  Scenario: The emojis are found in the language of the user, and in English
    Given I navigate to page "/"
    And I select "Deutsch" in the language menu
    And I see a toaster with "Gespeichert!"
    When I open the chat with "bob" from his profile
    And the browser has stored the "de" emoji data
    And I open the emoji picker of the message field
    Then the emoji picker finds "🐶" for "Hund"
    And the emoji picker finds "🏠" for "house"

  # The message field keeps its search while the chat is open, and the browser has the emojis of the
  # language before stored by then: a search must not answer from those while the new ones load.
  # French, as the browser still has the German file of the scenario above and would not ask for it.
  Scenario: Switching the language in an open chat switches the search of the message field
    Given the "fr" emoji data is held back
    When I open the chat with "bob" from his profile
    And I type ":dog" into the message field
    Then the message field suggests "🐶"
    When I select "Français" in the language menu
    And I type ":chien" into the message field
    And the emoji data held back arrives
    Then the message field suggests "🐶"
