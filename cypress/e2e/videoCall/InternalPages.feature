Feature: A video call goes on while an internal page is open
  As somebody in a video call
  I want to read the data privacy, the terms or the FAQ without leaving the call
  So that a click on such a page does not cut me off (#11258)

  # A real LiveKit connection is beyond the e2e stack (see README.md). The call window is opened
  # with its pre-join dialog instead: what ended the call was the window being taken off the page
  # with the layout, and the pre-join dialog lives in the same window. Its backdrop covers the
  # footer, so the page is opened through the router, as the footer link does.

  Background:
    Given the following "users" are in the database:
      | slug  | email             | password | id    | name  | termsAndConditionsAgreedVersion |
      | alice | alice@example.org | 1234     | alice | Alice | 0.0.4                           |
    And the following "groups" are in the database:
      | id         | name       | slug       | ownerId | template | description                                                                                                                  |
      | call-group | Call Group | call-group | alice   | public   | This is a public group for end-to-end testing of a video call that goes on while an internal page is open. Over 100 chars. |

  Scenario: The call window stays when the data privacy page opens
    Given "alice" is a member of group "call-group"
    And I am logged in as "alice"
    And I navigate to page "/groups/call-group/call-group"
    When I click on the video-call button
    Then I see the video-call pre-join dialog
    When I open the internal page "/data-privacy"
    Then I am on page "/data-privacy"
    And the video call window is still the one from before
