Feature: Links to other sites open in a new tab while a video call runs
  As somebody in a video call
  I want a link to another site to open in a new tab
  So that following it does not end my call (#11263)

  # A real LiveKit connection is beyond the e2e stack (see README.md), so the call is represented
  # by its phase in the store, which is what decides how such a link opens. A brand's links to
  # other sites open in a new tab in the default branding, so the link is put on the page here.

  Background:
    Given the following "users" are in the database:
      | slug  | email             | password | id    | name  | termsAndConditionsAgreedVersion |
      | alice | alice@example.org | 1234     | alice | Alice | 0.0.4                           |

  Scenario: A link to another site meant for this tab opens in a new tab during a call
    Given I am logged in as "alice"
    And I navigate to page "/"
    And I am in a video call
    When I click a link to "https://example.org/" that opens in this tab
    Then "https://example.org/" opens in a new tab
    And the page has not been left
