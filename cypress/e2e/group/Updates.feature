Feature: A group edited elsewhere
  As somebody looking at a group
  I want to see its new picture, name or description right away
  So that I do not have to reload the page to see the group as it is now

  # #10681: the change is made through the real API by the owner, as if in another browser;
  # the page open here is never reloaded.

  Background:
    Given the following "users" are in the database:
      | slug    | email               | password | id      | name    | termsAndConditionsAgreedVersion |
      | owner   | owner@example.org   | 1234     | owner   | Olivia  | 0.0.4                           |
      | visitor | visitor@example.org | 1234     | visitor | Vincent | 0.0.4                           |
    And the following "groups" are in the database:
      | id          | name        | slug        | template | ownerId | about             | description                                                  | actionRadius |
      | open-circle | Open Circle | open-circle | public   | owner   | Everybody welcome | A public group anybody may walk into, to see its name move. | regional     |

  Scenario: A visitor sees the group renamed meanwhile
    Given I am logged in as "visitor"
    When I navigate to page "/groups/open-circle/open-circle"
    Then the group is called "Open Circle"
    When "owner" renames the group "open-circle" to "Wide Circle" elsewhere
    Then the group is called "Wide Circle"
