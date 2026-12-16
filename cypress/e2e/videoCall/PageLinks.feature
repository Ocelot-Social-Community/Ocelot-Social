Feature: A link to the page under a video call parks it
  As somebody in a video call
  I want a link to the page under the call to take me to that page
  So that the call makes room for the page, also when the link leads where I already am (#11155)

  # LiveKit cannot run here (see README.md): the call runs in the real page on a stand-in for its
  # client library (cypress/support/fakeLiveKit.js), as in MuteAll.feature.

  Background:
    Given the following "users" are in the database:
      | slug  | email             | password | id    | name  | termsAndConditionsAgreedVersion |
      | alice | alice@example.org | 1234     | alice | Alice | 0.0.4                           |
    And the following "groups" are in the database:
      | id         | name       | slug       | ownerId | template | description                                                                                                          |
      | call-group | Call Group | call-group | alice   | public   | This is a public group for end-to-end testing of links under a video call. The description must be over 100 characters. |
    And "alice" is a member of group "call-group"
    And I am logged in as "alice"
    And the video call of group "call-group" runs with:
      | userId | name | micOn |
      | bob    | Bob  | true  |
    And in the video call "alice" moderates

  Scenario: The logo on the start page parks the call brought up there
    When I join the video call of group "call-group"
    And I park the video call
    And I click the logo in the header
    Then I am on page "^/$"
    When I bring the video call up again
    Then I am on page "^/$"
    When I click the logo in the header
    Then the video call is parked
    And I am on page "^/$"
